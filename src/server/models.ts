import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { MODEL_BUDGET } from "@/lib/assets/budgets";
import { isGlb, optimizeGlb } from "@/lib/assets/optimize";
import type { OptimizeReport } from "@/lib/assets/report";
import { db } from "@/server/db";
import { getObject, putObject } from "@/server/storage";

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/**
 * Enregistre un GLB source (bucket privé) pour un produit.
 * Le fichier d'origine est conservé tel quel : on peut relancer l'optimisation plus tard
 * avec d'autres réglages sans redemander le fichier à l'admin.
 */
export async function storeModelSource(productId: string, bytes: Uint8Array, originalName: string) {
  if (bytes.byteLength > MODEL_BUDGET.maxSourceBytes) {
    throw new Error(`Fichier trop lourd (${(bytes.byteLength / 1048576).toFixed(0)} Mo, maximum ${MODEL_BUDGET.maxSourceBytes / 1048576} Mo).`);
  }
  if (!isGlb(bytes)) throw new Error("Fichier invalide : un GLB (glTF 2.0 binaire) est attendu.");

  const hash = sha256(bytes);
  const key = `models/source/${productId}/${hash.slice(0, 16)}.glb`;
  await putObject({ bucket: "PRIVATE", key, body: bytes, contentType: "model/gltf-binary" });

  return db.asset.upsert({
    where: { key },
    update: {},
    create: { kind: "MODEL_SOURCE", bucket: "PRIVATE", key, mime: "model/gltf-binary", bytes: bytes.byteLength, sha256: hash, meta: { originalName } },
  });
}

/**
 * Optimise le GLB source d'un produit et publie le résultat (bucket public).
 * Appelé par le job « optimize-model » et par le seed. Idempotent : même source → même clé.
 */
export async function processModelSource(productId: string, sourceAssetId: string): Promise<OptimizeReport> {
  const source = await db.asset.findUniqueOrThrow({ where: { id: sourceAssetId } });
  const input = await getObject("PRIVATE", source.key);
  const { output, report } = await optimizeGlb(input);

  const hash = sha256(output);
  const key = `models/${productId}/${hash.slice(0, 16)}.glb`;
  await putObject({ bucket: "PUBLIC", key, body: output, contentType: "model/gltf-binary" });

  const data = {
    kind: "MODEL_OPTIMIZED",
    bucket: "PUBLIC",
    key,
    mime: "model/gltf-binary",
    bytes: output.byteLength,
    triangles: report.after.triangles,
    sha256: hash,
    meta: report as unknown as Prisma.InputJsonValue,
  } as const;

  await db.$transaction(async (tx) => {
    const optimized = await tx.asset.upsert({ where: { key }, update: { meta: data.meta }, create: data });
    // Libère d'abord les liens uniques éventuellement portés par un autre produit ou une ancienne version.
    await tx.product.update({
      where: { id: productId },
      data: { sourceAssetId: source.id, modelAssetId: optimized.id },
    });
  });

  return report;
}
