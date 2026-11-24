/**
 * Pipeline d'optimisation des modèles 3D (gltf-transform).
 * Utilisé par le job « optimize-model » (upload admin), le seed et la CLI `pnpm assets:optimize`.
 * Exécuté côté serveur uniquement (Node) : dépend de sharp et des encodeurs meshopt.
 *
 * Ordre : nettoyer (dedup, prune, weld) → simplifier si > budget → textures (resize + WebP) → meshopt.
 */
import { Document, NodeIO, PropertyType, type Mesh, type Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, getBounds, meshopt, prune, simplifyPrimitive, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { BASE_MATERIAL_PREFIX, MODEL_BUDGET, PRINT_ZONE_PREFIX } from "./budgets";
import type { AssetAlert, ModelStats, OptimizeReport, PrintZoneMesh } from "./report";

export interface OptimizeOptions {
  /** Taille maximale des textures (2048 par défaut, 1024 pour la variante mobile) */
  textureSize?: number;
  maxTriangles?: number;
}

export interface OptimizeResult {
  output: Uint8Array;
  report: OptimizeReport;
}

let ioPromise: Promise<NodeIO> | undefined;

/** NodeIO partagé, avec les extensions glTF et les codecs meshopt enregistrés. */
export function getIO(): Promise<NodeIO> {
  ioPromise ??= (async () => {
    await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
    return new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
  })();
  return ioPromise;
}

/** Vérifie la signature binaire d'un GLB (« glTF » + version 2) : ne jamais se fier à l'extension. */
export function isGlb(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(0, true) === 0x46546c67 && view.getUint32(4, true) === 2;
}

export async function readGlb(bytes: Uint8Array): Promise<Document> {
  if (!isGlb(bytes)) throw new Error("Fichier invalide : un GLB (glTF 2.0 binaire) est attendu.");
  return (await getIO()).readBinary(bytes);
}

function primitiveTriangles(prim: Primitive): number {
  const count = prim.getIndices()?.getCount() ?? prim.getAttribute("POSITION")?.getCount() ?? 0;
  return prim.getMode() === 4 /* TRIANGLES */ ? Math.floor(count / 3) : 0;
}

function meshTriangles(mesh: Mesh): number {
  return mesh.listPrimitives().reduce((sum, p) => sum + primitiveTriangles(p), 0);
}

const round = (n: number, digits = 5) => Number(n.toFixed(digits));

/** Statistiques d'un document (triangles, textures, zones d'impression trouvées…). */
export function collectStats(doc: Document, bytes: number): ModelStats {
  const root = doc.getRoot();
  let triangles = 0;
  let vertices = 0;
  const meshNames = new Set<string>();
  const uvSurfaces: PrintZoneMesh[] = [];

  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    // Le nom utile est celui du nœud (c'est lui que three.js expose), à défaut celui du mesh.
    const name = node.getName() || mesh.getName();
    meshNames.add(name);
    const tri = meshTriangles(mesh);
    triangles += tri;
    for (const prim of mesh.listPrimitives()) vertices += prim.getAttribute("POSITION")?.getCount() ?? 0;

    // Toute surface avec des UV peut porter un visuel (patron complet d'un vêtement, bande d'un mug…).
    const hasAnyUv = mesh.listPrimitives().some((p) => p.getAttribute("TEXCOORD_0"));
    if (hasAnyUv || name.startsWith(PRINT_ZONE_PREFIX)) {
      let hasUv = true;
      let inRange = true;
      for (const prim of mesh.listPrimitives()) {
        const uv = prim.getAttribute("TEXCOORD_0");
        if (!uv) {
          hasUv = false;
          continue;
        }
        const min = uv.getMinNormalized([]);
        const max = uv.getMaxNormalized([]);
        const eps = 1e-3;
        if ((min[0] ?? 0) < -eps || (min[1] ?? 0) < -eps || (max[0] ?? 0) > 1 + eps || (max[1] ?? 0) > 1 + eps) inRange = false;
      }
      const b = getBounds(node);
      const printMm = hasUv ? estimatePrintSize(mesh, node.getWorldMatrix()) : undefined;
      // UV dégénérées (toutes à 0, ex. corps d'un objet sans dépliage) : pas une surface utilisable.
      if (!name.startsWith(PRINT_ZONE_PREFIX) && !printMm) continue;
      uvSurfaces.push({
        meshName: name,
        slug: (name.startsWith(PRINT_ZONE_PREFIX) ? name.slice(PRINT_ZONE_PREFIX.length) : name).toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "zone",
        triangles: tri,
        hasUv,
        uvInUnitRange: hasUv && inRange,
        sizeMm: [round((b.max[0] - b.min[0]) * 1000, 2), round((b.max[1] - b.min[1]) * 1000, 2), round((b.max[2] - b.min[2]) * 1000, 2)],
        ...(printMm ? { printMm } : {}),
      });
    }
  }

  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const bounds = scene ? getBounds(scene) : { min: [0, 0, 0], max: [0, 0, 0] };

  return {
    bytes,
    triangles,
    vertices,
    meshes: [...meshNames].sort(),
    materials: root.listMaterials().map((m) => m.getName()),
    textures: root.listTextures().map((t) => {
      const size = t.getSize() ?? [0, 0];
      return { name: t.getName() || t.getURI() || "texture", mime: t.getMimeType(), width: size[0], height: size[1], bytes: t.getImage()?.byteLength ?? 0 };
    }),
    bounds: {
      min: [round(bounds.min[0] ?? 0), round(bounds.min[1] ?? 0), round(bounds.min[2] ?? 0)],
      max: [round(bounds.max[0] ?? 0), round(bounds.max[1] ?? 0), round(bounds.max[2] ?? 0)],
    },
    printZones: uvSurfaces.filter((z) => z.meshName.startsWith(PRINT_ZONE_PREFIX)),
    uvSurfaces,
  };
}

/**
 * Estime la taille imprimée d'une zone UV : pour chaque triangle, on calcule combien de mètres
 * correspondent à une unité de U et de V (jacobienne position/UV), moyenné par l'aire UV.
 * Résultat juste sur un plan comme sur un cylindre (mug) ou un torse, tant que les UV ne sont pas déformées.
 */
function estimatePrintSize(mesh: Mesh, world: ArrayLike<number>): [number, number] | undefined {
  let sumU = 0, sumV = 0, sumW = 0;
  const p = [0, 0, 0], q = [0, 0, 0], r = [0, 0, 0], a = [0, 0], b = [0, 0], c = [0, 0];
  const tx = (v: number[]) => {
    const [x = 0, y = 0, z = 0] = v;
    return [world[0]! * x + world[4]! * y + world[8]! * z + world[12]!, world[1]! * x + world[5]! * y + world[9]! * z + world[13]!, world[2]! * x + world[6]! * y + world[10]! * z + world[14]!];
  };
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    const uv = prim.getAttribute("TEXCOORD_0");
    if (!pos || !uv) continue;
    const idx = prim.getIndices();
    const count = idx ? idx.getCount() : pos.getCount();
    for (let i = 0; i + 2 < count; i += 3) {
      const [i0, i1, i2] = idx ? [idx.getScalar(i), idx.getScalar(i + 1), idx.getScalar(i + 2)] : [i, i + 1, i + 2];
      const P0 = tx(pos.getElement(i0, p)), P1 = tx(pos.getElement(i1, q)), P2 = tx(pos.getElement(i2, r));
      uv.getElement(i0, a); uv.getElement(i1, b); uv.getElement(i2, c);
      const du1 = b[0]! - a[0]!, dv1 = b[1]! - a[1]!, du2 = c[0]! - a[0]!, dv2 = c[1]! - a[1]!;
      const det = du1 * dv2 - du2 * dv1;
      const area = Math.abs(det) / 2;
      if (area < 1e-10) continue;
      const e1 = [P1[0]! - P0[0]!, P1[1]! - P0[1]!, P1[2]! - P0[2]!];
      const e2 = [P2[0]! - P0[0]!, P2[1]! - P0[1]!, P2[2]! - P0[2]!];
      // dP/du = (e1·dv2 − e2·dv1) / det ; dP/dv = (e2·du1 − e1·du2) / det
      const dPdu = e1.map((v, k) => (v * dv2 - e2[k]! * dv1) / det);
      const dPdv = e2.map((v, k) => (v * du1 - e1[k]! * du2) / det);
      sumU += Math.hypot(...dPdu) * area;
      sumV += Math.hypot(...dPdv) * area;
      sumW += area;
    }
  }
  if (sumW === 0) return undefined;
  return [round((sumU / sumW) * 1000, 1), round((sumV / sumW) * 1000, 1)];
}

/** Alertes de conformité aux conventions et aux budgets. */
export function buildAlerts(stats: ModelStats, budget = { maxTriangles: MODEL_BUDGET.maxTriangles as number, maxBytes: MODEL_BUDGET.maxBytes as number }): AssetAlert[] {
  const alerts: AssetAlert[] = [];
  const fr = new Intl.NumberFormat("fr-FR");

  if (stats.triangles === 0) {
    alerts.push({ level: "error", code: "empty", message: "Le modèle ne contient aucun triangle." });
  }
  if (stats.triangles > budget.maxTriangles) {
    alerts.push({
      level: "error",
      code: "triangles",
      message: `${fr.format(stats.triangles)} triangles après optimisation (budget : ${fr.format(budget.maxTriangles)}). Simplifiez le modèle dans votre logiciel 3D.`,
    });
  }
  if (stats.bytes > budget.maxBytes) {
    alerts.push({
      level: "error",
      code: "bytes",
      message: `Le modèle optimisé pèse ${(stats.bytes / 1048576).toFixed(1)} Mo (budget : ${(budget.maxBytes / 1048576).toFixed(0)} Mo).`,
    });
  }

  const size = stats.bounds.max.map((v, i) => v - (stats.bounds.min[i] ?? 0));
  const largest = Math.max(...size);
  if (stats.triangles > 0 && (largest < 0.02 || largest > 5)) {
    alerts.push({
      level: "warning",
      code: "scale",
      message: `Échelle suspecte : le modèle mesure ${(largest * 100).toFixed(1)} cm dans sa plus grande dimension. Convention : 1 unité = 1 mètre.`,
    });
  }
  const height = size[1] ?? 0;
  if (stats.triangles > 0 && Math.abs(stats.bounds.min[1]) > Math.max(0.005, height * 0.05)) {
    alerts.push({ level: "warning", code: "origin", message: "L'origine n'est pas au centre de la base (le point le plus bas devrait être à y = 0)." });
  }
  const cx = (stats.bounds.min[0] + stats.bounds.max[0]) / 2;
  const cz = (stats.bounds.min[2] + stats.bounds.max[2]) / 2;
  if (stats.triangles > 0 && Math.hypot(cx, cz) > Math.max(0.005, largest * 0.2)) {
    alerts.push({ level: "warning", code: "centering", message: "Le modèle n'est pas centré sur l'axe vertical (X et Z)." });
  }

  if (!stats.materials.some((m) => m.toLowerCase().startsWith(BASE_MATERIAL_PREFIX))) {
    alerts.push({
      level: "warning",
      code: "base-material",
      message: "Aucun matériau nommé « base » : la couleur du support s'appliquera à tous les matériaux.",
    });
  }

  if (stats.uvSurfaces.length === 0) {
    alerts.push({
      level: "error",
      code: "no-uv",
      message: "Aucune surface n'a de coordonnées UV : impossible d'y placer un visuel. Dépliez les UV du modèle (Blender : UV › Déplier) et renvoyez-le.",
    });
  } else if (!stats.uvSurfaces.some((z) => z.uvInUnitRange)) {
    alerts.push({ level: "error", code: "uv-range", message: "Les UV du modèle sortent du carré 0-1 : regroupez-les dans le carré (Blender : UV › Mettre à l'échelle des îlots / Regrouper les îlots)." });
  }
  for (const zone of stats.printZones) {
    if (!zone.hasUv) {
      alerts.push({ level: "error", code: "zone-uv-missing", message: `${zone.meshName} n'a pas de coordonnées UV.` });
    } else if (!zone.uvInUnitRange) {
      alerts.push({ level: "error", code: "zone-uv-range", message: `Les UV de ${zone.meshName} sortent du carré 0-1.` });
    }
  }
  return alerts;
}

/**
 * Ramène dans le carré 0-1 les UV d'une primitive qui tiennent entières dans une autre « tuile »
 * (ex. u entre 2,09 et 2,99, fréquent sur les modèles exportés de Sketchfab ou de 3ds Max).
 * Sans perte : les textures glTF se répètent par défaut, la tuile 2 affiche exactement la tuile 0.
 * Renvoie le nombre de jeux d'UV recentrés.
 */
export function normalizeUvTiles(doc: Document): number {
  let shifted = 0;
  const done = new Set<unknown>();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const uv = prim.getAttribute("TEXCOORD_0");
      if (!uv || done.has(uv) || uv.getNormalized() || uv.getComponentType() !== 5126) continue;
      done.add(uv);
      const min = uv.getMin([]);
      const max = uv.getMax([]);
      const eps = 1e-4;
      const tu = Math.floor((min[0] ?? 0) + eps);
      const tv = Math.floor((min[1] ?? 0) + eps);
      const fitsU = Math.floor((max[0] ?? 0) - eps) === tu;
      const fitsV = Math.floor((max[1] ?? 0) - eps) === tv;
      const du = fitsU ? tu : 0;
      const dv = fitsV ? tv : 0;
      if (du === 0 && dv === 0) continue;
      const el = [0, 0];
      for (let i = 0; i < uv.getCount(); i++) {
        uv.getElement(i, el);
        uv.setElement(i, [(el[0] ?? 0) - du, (el[1] ?? 0) - dv]);
      }
      shifted++;
    }
  }
  return shifted;
}

/** Rapport seul, sans modifier le fichier (CLI `pnpm assets:inspect`). */
export async function inspectGlb(input: Uint8Array): Promise<{ stats: ModelStats; alerts: AssetAlert[] }> {
  const doc = await readGlb(input);
  const shifted = normalizeUvTiles(doc);
  const stats = collectStats(doc, input.byteLength);
  if (shifted > 0) return { stats, alerts: [{ level: "info", code: "uv-tiles", message: "UV recentrées dans le carré 0-1 (elles étaient décalées d'une ou plusieurs tuiles)." }, ...buildAlerts(stats)] };
  return { stats, alerts: buildAlerts(stats) };
}

export async function optimizeGlb(input: Uint8Array, options: OptimizeOptions = {}): Promise<OptimizeResult> {
  const started = performance.now();
  const textureSize = options.textureSize ?? MODEL_BUDGET.textureSize;
  const maxTriangles = options.maxTriangles ?? MODEL_BUDGET.maxTriangles;

  const io = await getIO();
  const doc = await readGlb(input);
  doc.setLogger(new SilentLogger());
  const before = collectStats(doc, input.byteLength);

  // Les animations et caméras embarquées ne servent pas à une maquette produit.
  // - dedup sans les matériaux : deux matériaux identiques aujourd'hui (« base » et « print ») doivent rester
  //   distincts, l'un est recoloré, l'autre reçoit le visuel.
  // - keepAttributes : les UV des zones d'impression ne sont liées à aucune texture dans le fichier
  //   (la texture est générée dans le navigateur) ; sans cette option, prune les supprimerait.
  await doc.transform(
    dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE] }),
    prune({ keepAttributes: true, keepLeaves: false }),
    weld(),
  );
  const uvShifted = normalizeUvTiles(doc);

  // Simplification seulement si nécessaire, et jamais sur les zones d'impression :
  // déformer leurs UV décalerait le visuel par rapport au fichier d'impression.
  let simplified = false;
  const printZoneTriangles = before.printZones.reduce((s, z) => s + z.triangles, 0);
  const simplifiable = before.triangles - printZoneTriangles;
  if (before.triangles > maxTriangles && simplifiable > 0) {
    const target = Math.max(maxTriangles - printZoneTriangles, 1000);
    const ratio = Math.min(1, Math.max(0.02, (target / simplifiable) * 0.97));
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh || (node.getName() || mesh.getName()).startsWith(PRINT_ZONE_PREFIX)) continue;
      for (const prim of mesh.listPrimitives()) {
        if (primitiveTriangles(prim) < 64) continue;
        simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio, error: 0.002, lockBorder: true });
      }
    }
    simplified = true;
    await doc.transform(prune({ keepAttributes: true }));
  }

  if (doc.getRoot().listTextures().length > 0) {
    await doc.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [textureSize, textureSize], quality: 85 }));
  }

  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));

  const output = await io.writeBinary(doc);
  // Relecture du fichier produit : le rapport décrit ce qui sera réellement servi au client.
  const after = collectStats(await io.readBinary(output), output.byteLength);
  const alerts = buildAlerts(after, { maxTriangles, maxBytes: MODEL_BUDGET.maxBytes });
  if (uvShifted > 0) alerts.unshift({ level: "info", code: "uv-tiles", message: "UV recentrées dans le carré 0-1 (elles étaient décalées d'une ou plusieurs tuiles)." });
  if (simplified) alerts.unshift({ level: "info", code: "simplified", message: `Géométrie simplifiée automatiquement : ${new Intl.NumberFormat("fr-FR").format(before.triangles)} → ${new Intl.NumberFormat("fr-FR").format(after.triangles)} triangles.` });

  return {
    output,
    report: {
      before,
      after,
      simplified,
      textureSize,
      alerts,
      publishable: !alerts.some((a) => a.level === "error"),
      durationMs: Math.round(performance.now() - started),
    },
  };
}

/** gltf-transform écrit ses messages sur la console par défaut : on les coupe (le rapport suffit). */
class SilentLogger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(text: string): void {
    console.error("[gltf-transform]", text);
  }
}
