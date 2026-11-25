import "server-only";
/**
 * Patrons UV des zones d'un produit, calculés depuis le GLB optimisé puis mis en cache dans les
 * métadonnées de l'asset (clé = noms des meshes de la zone). Premier appel : ~0,1 à 1 s côté
 * serveur ; ensuite une simple lecture. Le navigateur reçoit le patron prêt à dessiner.
 */
import type { Document } from "@gltf-transform/core";
import type { Prisma } from "@/generated/prisma/client";
import { readGlb } from "@/lib/assets/optimize";
import { computeUvLayout, type UvLayoutData, type UvMeshInput } from "@/lib/uv-layout/compute";
import { db } from "@/server/db";
import { getObject } from "@/server/storage";

/** Version du calcul : l'incrémenter invalide les patrons en cache. */
const LAYOUT_VERSION = 1;

type Cache = Record<string, UvLayoutData | null>;

function meshNames(meshName: string) {
  return meshName
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);
}

function cacheKey(meshName: string) {
  return `v${LAYOUT_VERSION}:${meshNames(meshName).sort().join(",")}`;
}

/** Géométrie des nœuds nommés (positions, UV, indices, matrice monde), valeurs déquantifiées. */
function meshInputs(doc: Document, names: string[]): UvMeshInput[] {
  const wanted = new Set(names);
  const out: UvMeshInput[] = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const name = node.getName() || mesh.getName();
    if (!wanted.has(name)) continue;
    const matrix = node.getWorldMatrix() as unknown as number[];
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue; // TRIANGLES
      const pos = prim.getAttribute("POSITION");
      const uv = prim.getAttribute("TEXCOORD_0");
      if (!pos || !uv) continue;
      const n = pos.getCount();
      const positions = new Float32Array(n * 3);
      const uvs = new Float32Array(n * 2);
      const p: number[] = [];
      const t: number[] = [];
      for (let i = 0; i < n; i++) {
        // getElement applique la normalisation des attributs quantifiés (meshopt / KHR_mesh_quantization).
        pos.getElement(i, p);
        uv.getElement(i, t);
        positions.set(p.slice(0, 3), i * 3);
        uvs.set(t.slice(0, 2), i * 2);
      }
      const idx = prim.getIndices();
      out.push({ positions, uvs, indices: idx ? Uint32Array.from(idx.getArray() ?? []) : null, matrix });
    }
  }
  return out;
}

/**
 * Patrons des zones UV d'un modèle, indexés par meshName. Calcule et enregistre ceux qui manquent.
 * Ne lève jamais : en cas de problème, la zone n'a pas de patron (le gabarit affiche la feuille).
 */
export async function getUvLayouts(modelAssetId: string, zones: { meshName: string; method: string }[]): Promise<Record<string, UvLayoutData>> {
  const uvZones = zones.filter((z) => z.method === "UV");
  if (uvZones.length === 0) return {};
  const asset = await db.asset.findUnique({ where: { id: modelAssetId }, select: { key: true, bucket: true, meta: true } });
  if (!asset) return {};
  const meta = (asset.meta ?? {}) as Record<string, unknown>;
  const cache: Cache = { ...((meta.uvLayouts as Cache | undefined) ?? {}) };

  const missing = uvZones.filter((z) => !(cacheKey(z.meshName) in cache));
  if (missing.length > 0) {
    try {
      const doc = await readGlb(await getObject(asset.bucket, asset.key));
      for (const z of missing) cache[cacheKey(z.meshName)] = computeUvLayout(meshInputs(doc, meshNames(z.meshName)));
      // Écriture concurrente possible (deux premiers visiteurs) : même résultat, sans conséquence.
      await db.asset.update({ where: { id: modelAssetId }, data: { meta: { ...meta, uvLayouts: cache } as unknown as Prisma.InputJsonValue } });
    } catch (e) {
      console.error("Calcul du patron UV impossible", modelAssetId, e);
    }
  }

  const out: Record<string, UvLayoutData> = {};
  for (const z of uvZones) {
    const layout = cache[cacheKey(z.meshName)];
    if (layout) out[z.meshName] = layout;
  }
  return out;
}

/** Calcule à l'avance les patrons manquants d'un produit (après envoi du modèle ou modification d'une zone). */
export async function warmUvLayouts(productId: string): Promise<void> {
  const product = await db.product.findUnique({ where: { id: productId }, select: { modelAssetId: true, zones: { select: { meshName: true, method: true } } } });
  if (product?.modelAssetId) await getUvLayouts(product.modelAssetId, product.zones);
}
