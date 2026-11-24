import { NextResponse } from "next/server";
import { z } from "zod";
import { createZip } from "@/lib/zip";
import { writeAudit } from "@/server/audit";
import { AuthorizationError, requireAction } from "@/server/auth-guard";
import { db } from "@/server/db";
import { getObject, signedDownloadUrl } from "@/server/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

const querySchema = z.object({
  /** logos : fichiers originaux du client ; vues : 4 vues sans filigrane ; tout : les deux */
  contenu: z.enum(["logos", "vues", "tout"]).default("tout"),
  /** Un seul fichier (id d'asset) : redirection vers une URL signée au lieu d'un ZIP */
  fichier: z.string().max(40).optional(),
});

const ANGLE_NAMES = { FRONT: "avant", RIGHT: "droite", BACK: "arriere", LEFT: "gauche" } as const;

function safeName(name: string) {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "_").slice(0, 100) || "fichier";
}

/**
 * Téléchargements de l'équipe pour une maquette client : logos originaux et vues sans filigrane
 * (bucket privé). Droit « mockup.download » vérifié en base, chaque téléchargement est journalisé.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let userId: string;
  try {
    userId = (await requireAction("mockup.download")).id;
  } catch (e) {
    if (e instanceof AuthorizationError) return NextResponse.json({ error: "Action non autorisée." }, { status: 403 });
    throw e;
  }
  const { id } = await params;
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const mockup = await db.mockup.findUnique({
    where: { id },
    select: {
      reference: true,
      views: { where: { watermarked: false }, select: { angle: true, asset: { select: { id: true, key: true } } } },
      uploads: { select: { originalName: true, originalAsset: { select: { id: true, key: true, mime: true } } } },
    },
  });
  if (!mockup) return NextResponse.json({ error: "Maquette introuvable." }, { status: 404 });

  const files = [
    ...(query.data.contenu !== "vues"
      ? mockup.uploads.map((u, i) => {
          const ext = u.originalAsset.mime.split("/")[1]?.replace("jpeg", "jpg") ?? "bin";
          const base = safeName(u.originalName.replace(/\.[a-z0-9]+$/i, ""));
          return { assetId: u.originalAsset.id, key: u.originalAsset.key, name: `logos/${i + 1}-${base}.${ext}` };
        })
      : []),
    ...(query.data.contenu !== "logos"
      ? mockup.views.map((v) => ({ assetId: v.asset.id, key: v.asset.key, name: `vues/${mockup.reference}-${ANGLE_NAMES[v.angle]}.png` }))
      : []),
  ];

  if (query.data.fichier) {
    const file = files.find((f) => f.assetId === query.data.fichier);
    if (!file) return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
    await writeAudit({ userId, action: "mockup.download", entity: "Mockup", entityId: id, diff: { file: file.name } });
    return NextResponse.redirect(await signedDownloadUrl(file.key, { expiresIn: 120, filename: file.name.split("/").pop() }), 302);
  }

  if (files.length === 0) return NextResponse.json({ error: "Aucun fichier pour cette maquette." }, { status: 404 });
  const entries = await Promise.all(files.map(async (f) => ({ name: f.name, data: await getObject("PRIVATE", f.key) })));
  const zip = createZip(entries);
  await writeAudit({ userId, action: "mockup.download", entity: "Mockup", entityId: id, diff: { zip: query.data.contenu, files: files.length } });

  const label = query.data.contenu === "tout" ? "fichiers" : query.data.contenu;
  return new NextResponse(zip, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${mockup.reference}-${label}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}
