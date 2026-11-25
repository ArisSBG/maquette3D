import { NextResponse } from "next/server";
import { MODEL_BUDGET } from "@/lib/assets/budgets";
import { writeAudit } from "@/server/audit";
import { AuthorizationError, requireAction } from "@/server/auth-guard";
import { db } from "@/server/db";
import { processModelSource, storeModelSource } from "@/server/models";
import { warmUvLayouts } from "@/server/uv-layout";

// Optimisation d'un GLB : quelques secondes au plus pour un modèle raisonnable.
export const maxDuration = 120;

/**
 * Envoi d'un modèle 3D (.glb) pour un produit, depuis le back office.
 * Le fichier est vérifié (signature glTF binaire, taille), conservé tel quel en privé,
 * optimisé, puis publié ; le rapport est renvoyé pour affichage immédiat.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let userId: string;
  try {
    userId = (await requireAction("product.write")).id;
  } catch (e) {
    if (e instanceof AuthorizationError) return NextResponse.json({ error: "Action non autorisée." }, { status: 403 });
    throw e;
  }

  const { id } = await params;
  const product = await db.product.findUnique({ where: { id }, select: { id: true, slug: true, _count: { select: { zones: true } } } });
  if (!product) return NextResponse.json({ error: "Produit introuvable." }, { status: 404 });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MODEL_BUDGET.maxSourceBytes + 1024 * 1024) {
    return NextResponse.json({ error: `Fichier trop lourd (maximum ${MODEL_BUDGET.maxSourceBytes / 1048576} Mo).` }, { status: 413 });
  }

  let file: File | null = null;
  try {
    const form = await request.formData();
    const entry = form.get("file");
    file = entry instanceof File ? entry : null;
  } catch {
    return NextResponse.json({ error: "Envoi invalide." }, { status: 400 });
  }
  if (!file) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const source = await storeModelSource(product.id, bytes, file.name.slice(0, 200));
    const report = await processModelSource(product.id, source.id);

    // Premier modèle d'un produit sans zone : on crée les zones à partir des meshes print_zone_*,
    // ou, à défaut, des surfaces dépliées en UV (patron complet d'un vêtement…), avec la taille
    // réelle estimée depuis le modèle. L'admin n'a plus qu'à vérifier.
    let createdZones = 0;
    if (product._count.zones === 0) {
      const candidates = report.after.printZones.length > 0 ? report.after.printZones : report.after.uvSurfaces;
      for (const [i, z] of candidates.entries()) {
        if (!z.uvInUnitRange) continue;
        const [w, h] = z.printMm ?? [z.sizeMm[0], z.sizeMm[1]];
        await db.printZone.create({
          data: {
            productId: product.id,
            slug: z.slug.replace(/[^a-z0-9_]/gi, "_").toLowerCase() || `zone_${i + 1}`,
            name: report.after.printZones.length > 0 ? humanize(z.slug) : candidates.length === 1 ? "Patron" : `Patron ${humanize(z.slug)}`,
            meshName: z.meshName,
            method: "UV",
            widthMm: Math.max(1, Math.round(w)),
            heightMm: Math.max(1, Math.round(h)),
            bleedMm: 0,
            sortOrder: i,
            needsReview: true,
          },
        });
        createdZones++;
      }
    }

    // Patrons UV calculés tout de suite (le premier client n'aura pas à attendre).
    await warmUvLayouts(product.id);

    await writeAudit({
      userId,
      action: "product.model.upload",
      entity: "Product",
      entityId: product.id,
      diff: { file: file.name, bytes: bytes.byteLength, triangles: report.after.triangles, createdZones },
    });
    return NextResponse.json({ report, createdZones });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Échec du traitement du modèle.";
    console.error("[upload GLB]", e);
    return NextResponse.json({ error: message.startsWith("Fichier") ? message : "Impossible de traiter ce modèle. Vérifiez qu'il s'agit d'un GLB valide." }, { status: 422 });
  }
}

const NAMES: Record<string, string> = { front: "Devant", back: "Dos", recto: "Recto", verso: "Verso", wrap: "Tour", left: "Gauche", right: "Droite", top: "Dessus", lid: "Couvercle", side: "Côté" };

function humanize(slug: string) {
  if (NAMES[slug]) return NAMES[slug];
  const s = slug.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
