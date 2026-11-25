/**
 * Patron UV d'une zone (pièces à plat d'un vêtement, bande d'un mug…), calculé côté serveur une
 * fois par modèle puis envoyé au configurateur : le navigateur n'a plus à parcourir des milliers
 * de triangles (≈ 2 s sur un téléphone moyen) avant d'afficher le gabarit.
 *
 * Unités : UV glTF (0-1, v = 0 en haut de l'image, comme y dans le gabarit). Le client multiplie
 * par la taille de la zone en mm. Aucune dépendance à three.js (utilisable côté serveur).
 */
import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";

export interface UvMeshInput {
  /** Positions locales x,y,z */
  positions: Float32Array;
  /** UV u,v */
  uvs: Float32Array;
  indices: Uint32Array | null;
  /** Matrice monde (16 nombres, ordre colonne comme glTF / three.js) */
  matrix: number[];
}

export interface UvLayoutData {
  /** Contours des pièces : polygones (anneau extérieur puis trous), anneaux à plat x0,y0,x1,y1… */
  outline: number[][][];
  /** Boîtes des pièces, la principale (devant du produit) en premier */
  islands: { x: number; y: number; w: number; h: number }[];
  upRotation: 0 | 90 | 180 | 270;
  mirror: boolean;
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

function transform(m: number[], x: number, y: number, z: number): V3 {
  return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
}

const round = (n: number) => Math.round(n * 1e5) / 1e5;

export function computeUvLayout(meshes: UvMeshInput[]): UvLayoutData | null {
  const tris: number[] = []; // u,v ×3 par triangle
  const world: V3[] = []; // 3 sommets par triangle
  const triKeys: string[] = [];
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let c = k;
    while (parent.get(c) !== r) {
      const n = parent.get(c)!;
      parent.set(c, r);
      c = n;
    }
    return r;
  };
  const union = (a: string, b: string) => parent.set(find(a), find(b));

  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];

  for (const mesh of meshes) {
    const count = mesh.indices ? mesh.indices.length : mesh.uvs.length / 2;
    for (let i = 0; i + 2 < count; i += 3) {
      const ids = mesh.indices ? [mesh.indices[i]!, mesh.indices[i + 1]!, mesh.indices[i + 2]!] : [i, i + 1, i + 2];
      const pts = ids.map((id) => [mesh.uvs[id * 2]!, mesh.uvs[id * 2 + 1]!] as [number, number]);
      const [a, b, c] = pts as [[number, number], [number, number], [number, number]];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
      if (area < 1e-12) continue;
      const keys = pts.map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`);
      for (const k of keys) if (!parent.has(k)) parent.set(k, k);
      union(keys[0]!, keys[1]!);
      union(keys[0]!, keys[2]!);
      tris.push(a[0], a[1], b[0], b[1], c[0], c[1]);
      triKeys.push(keys[0]!);
      for (const id of ids) {
        const p = transform(mesh.matrix, mesh.positions[id * 3]!, mesh.positions[id * 3 + 1]!, mesh.positions[id * 3 + 2]!);
        world.push(p);
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k]!, p[k]!);
          max[k] = Math.max(max[k]!, p[k]!);
        }
      }
    }
  }
  if (triKeys.length === 0) return null;
  const center: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];

  // Pièces : boîtes, orientation vers l'avant (+Z), triangles par pièce.
  const pieces = new Map<string, { minX: number; minY: number; maxX: number; maxY: number; front: number; area: number; tris: number[] }>();
  for (let t = 0; t < triKeys.length; t++) {
    const root = find(triKeys[t]!);
    let p = pieces.get(root);
    if (!p) pieces.set(root, (p = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, front: 0, area: 0, tris: [] }));
    p.tris.push(t);
    for (let k = 0; k < 3; k++) {
      const x = tris[t * 6 + k * 2]!;
      const y = tris[t * 6 + k * 2 + 1]!;
      p.minX = Math.min(p.minX, x);
      p.minY = Math.min(p.minY, y);
      p.maxX = Math.max(p.maxX, x);
      p.maxY = Math.max(p.maxY, y);
    }
    const [q0, q1, q2] = [world[t * 3]!, world[t * 3 + 1]!, world[t * 3 + 2]!];
    const n = cross(sub(q1, q0), sub(q2, q0));
    const area = len(n);
    if (area < 1e-12) continue;
    const centroid: V3 = [(q0[0] + q1[0] + q2[0]) / 3 - center[0], (q0[1] + q1[1] + q2[1]) / 3 - center[1], (q0[2] + q1[2] + q2[2]) / 3 - center[2]];
    if (dot(n, centroid) <= 0) continue; // face intérieure (modèle à double paroi)
    p.front += n[2];
    p.area += area;
  }

  // Pièce principale : parmi les grandes, celle tournée vers l'avant (le devant d'un t-shirt, pas son dos).
  const byArea = [...pieces.entries()]
    .map(([root, b]) => ({ root, x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY, frontness: b.area > 0 ? b.front / b.area : -1 }))
    .sort((p, q) => q.w * q.h - p.w * p.h);
  const largest = byArea[0] ? byArea[0].w * byArea[0].h : 0;
  const primary = byArea.filter((i) => i.w * i.h >= largest * 0.6).sort((p, q) => q.frontness - p.frontness)[0];
  const ranked = primary ? [primary, ...byArea.filter((i) => i !== primary)] : byArea;

  // Contours : union des triangles de chaque pièce. Robuste aux modèles à double paroi (faces
  // intérieures et extérieures superposées), contrairement à la recherche des bords libres.
  const outline: number[][][] = [];
  for (const piece of pieces.values()) {
    const polys: Polygon[] = piece.tris.map((t) => [
      [
        [tris[t * 6]!, tris[t * 6 + 1]!],
        [tris[t * 6 + 2]!, tris[t * 6 + 3]!],
        [tris[t * 6 + 4]!, tris[t * 6 + 5]!],
        [tris[t * 6]!, tris[t * 6 + 1]!],
      ],
    ]);
    let merged: MultiPolygon;
    try {
      merged = polygonClipping.union(polys[0]!, ...polys.slice(1));
    } catch {
      merged = polys; // géométrie dégénérée : on garde les triangles tels quels
    }
    for (const poly of merged) outline.push(poly.map((ring) => ring.slice(0, -1).flatMap(([x, y]) => [round(x), round(y)])));
  }

  const orientation = detectOrientation(tris, world, triKeys, find, ranked[0]?.root, center);
  return {
    outline,
    islands: ranked.map(({ x, y, w, h }) => ({ x: round(x), y: round(y), w: round(w), h: round(h) })),
    ...orientation,
  };
}

/**
 * Orientation du patron par rapport au produit, mesurée sur la pièce principale : dans quelle
 * direction du patron le produit « monte » (Y monde) et vers où va sa « droite » vue de
 * l'extérieur. On en déduit la rotation (0/90/180/270°) et l'éventuel miroir qui remettent le
 * patron à l'endroit à l'écran. Seules les faces tournées vers l'extérieur comptent.
 * Calculé en unités UV : une zone très allongée (mm) pourrait en théorie changer le choix entre deux
 * rotations voisines, mais les gradients mesurés sont nets (haut / droite du produit) et l'écart négligeable.
 */
function detectOrientation(
  tris: number[],
  world: V3[],
  triKeys: string[],
  find: (k: string) => string,
  main: string | undefined,
  center: V3,
): { upRotation: UvLayoutData["upRotation"]; mirror: boolean } {
  const up: V3 = [0, 1, 0];
  let hx = 0, hy = 0, rx = 0, ry = 0;
  for (let t = 0; t < triKeys.length; t++) {
    if (find(triKeys[t]!) !== main) continue;
    const [p0, p1, p2] = [world[t * 3]!, world[t * 3 + 1]!, world[t * 3 + 2]!];
    let n = cross(sub(p1, p0), sub(p2, p0));
    const nl = len(n);
    if (nl < 1e-7) continue;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    const centroid: V3 = [(p0[0] + p1[0] + p2[0]) / 3 - center[0], (p0[1] + p1[1] + p2[1]) / 3 - center[1], (p0[2] + p1[2] + p2[2]) / 3 - center[2]];
    if (dot(n, centroid) <= 0) continue;
    let right = cross(up, n);
    const rl = len(right);
    if (rl < 1e-3) continue; // face horizontale : pas de « droite »
    right = [right[0] / rl, right[1] / rl, right[2] / rl];

    const [x0, y0, x1, y1, x2, y2] = [tris[t * 6]!, tris[t * 6 + 1]!, tris[t * 6 + 2]!, tris[t * 6 + 3]!, tris[t * 6 + 4]!, tris[t * 6 + 5]!];
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(det) < 1e-14) continue;
    const grad = (f0: number, f1: number, f2: number) => [((f1 - f0) * (y2 - y0) - (f2 - f0) * (y1 - y0)) / det, ((f2 - f0) * (x1 - x0) - (f1 - f0) * (x2 - x0)) / det];
    const [ghx, ghy] = grad(p0[1], p1[1], p2[1]);
    const [grx, gry] = grad(dot(p0, right), dot(p1, right), dot(p2, right));
    const w = Math.abs(det);
    hx += ghx! * w;
    hy += ghy! * w;
    rx += grx! * w;
    ry += gry! * w;
  }

  const lh = Math.hypot(hx, hy) || 1;
  const lr = Math.hypot(rx, ry) || 1;
  let best = { score: -Infinity, upRotation: 0 as UvLayoutData["upRotation"], mirror: false };
  for (const mirror of [false, true]) {
    for (const rot of [0, 90, 180, 270] as const) {
      const a = (rot * Math.PI) / 180;
      // Écran = rotation · (miroir horizontal ?) · patron ; on veut « droite » → +x et « monte » → −y (écran).
      const toScreen = (x: number, y: number) => {
        const mx = mirror ? -x : x;
        return [mx * Math.cos(a) - y * Math.sin(a), mx * Math.sin(a) + y * Math.cos(a)];
      };
      const [rsx] = toScreen(rx / lr, ry / lr);
      const [, hsy] = toScreen(hx / lh, hy / lh);
      const score = rsx! - hsy!;
      if (score > best.score + 1e-6) best = { score, upRotation: rot, mirror };
    }
  }
  return { upRotation: best.upRotation, mirror: best.mirror };
}
