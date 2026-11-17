import "server-only";
import { optimizeReportSchema } from "@/lib/assets/report";
import { db } from "@/server/db";

/** Ce qui empêche la publication, en clair (vide = publiable). */
export async function publicationBlockers(productId: string): Promise<string[]> {
  const p = await db.product.findUnique({
    where: { id: productId },
    select: { modelAsset: { select: { meta: true } }, _count: { select: { zones: true, colors: true } } },
  });
  if (!p) return ["Produit introuvable."];
  const blockers: string[] = [];
  if (!p.modelAsset) blockers.push("Ajoutez un modèle 3D (.glb).");
  else {
    const report = optimizeReportSchema.safeParse(p.modelAsset.meta);
    if (report.success && !report.data.publishable) blockers.push("Le modèle 3D a des alertes bloquantes : corrigez le fichier et renvoyez-le.");
  }
  if (p._count.zones === 0) blockers.push("Définissez au moins une zone d'impression.");
  if (p._count.colors === 0) blockers.push("Ajoutez au moins une couleur de support.");
  return blockers;
}

