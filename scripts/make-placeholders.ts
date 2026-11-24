/**
 * Génère des modèles de démonstration procéduraux (t-shirt, mug, carte de visite) au format GLB,
 * conformes aux conventions du projet : 1 unité = 1 m, Y vers le haut, face avant vers +Z,
 * origine au centre de la base, matériau recoloriable « base », meshes `print_zone_*` avec UV 0-1.
 *
 *   pnpm assets:placeholders   → assets/placeholders/{t-shirt,mug,carte-de-visite}.glb
 *
 * Ce sont des formes simples destinées à débloquer le développement : elles seront
 * remplacées par de vrais modèles via le back office.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Document, NodeIO, type Material } from "@gltf-transform/core";

type Vec3 = [number, number, number];

/** Accumulateur de géométrie indexée. */
class Geo {
  positions: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];

  vertex(p: Vec3, uv: [number, number] = [0, 0]): number {
    this.positions.push(...p);
    this.uvs.push(...uv);
    return this.positions.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    this.indices.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number) {
    this.indices.push(a, b, c, a, c, d);
  }
  /**
   * Grille (rows × cols sommets) reliée en quads. `closed` referme chaque ligne sur elle-même.
   * Sens des sommets : faces orientées vers l'extérieur quand les colonnes tournent en sens
   * trigonométrique vues du dessus et que les lignes montent.
   */
  grid(rows: number, cols: number, at: (r: number, c: number) => { p: Vec3; uv?: [number, number] }) {
    const start = this.positions.length / 3;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const v = at(r, c);
      this.vertex(v.p, v.uv);
    }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = start + r * cols + c;
      this.quad(a, a + 1, a + cols + 1, a + cols);
    }
  }
  /** Normales lissées (moyenne pondérée par l'aire des faces adjacentes). */
  normals(): Float32Array<ArrayBuffer> {
    const n = new Float32Array(this.positions.length);
    const P = this.positions;
    for (let i = 0; i < this.indices.length; i += 3) {
      const [a, b, c] = [this.indices[i]! * 3, this.indices[i + 1]! * 3, this.indices[i + 2]! * 3];
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
      const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        n[k] = n[k]! + nx;
        n[k + 1] = n[k + 1]! + ny;
        n[k + 2] = n[k + 2]! + nz;
      }
    }
    for (let i = 0; i < n.length; i += 3) {
      const len = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
      n[i] = n[i]! / len;
      n[i + 1] = n[i + 1]! / len;
      n[i + 2] = n[i + 2]! / len;
    }
    return n;
  }
}

function addMesh(doc: Document, name: string, geo: Geo, material: Material) {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const position = doc.createAccessor().setType("VEC3").setArray(new Float32Array(geo.positions)).setBuffer(buffer);
  const normal = doc.createAccessor().setType("VEC3").setArray(geo.normals()).setBuffer(buffer);
  // Les UV sont écrites « v vers le haut » dans ce script ; glTF place v = 0 en haut de l'image : on retourne v.
  const uv = doc.createAccessor().setType("VEC2").setArray(new Float32Array(geo.uvs.map((v, i) => (i % 2 === 1 ? 1 - v : v)))).setBuffer(buffer);
  const indices = doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(geo.indices)).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", position)
    .setAttribute("NORMAL", normal)
    .setAttribute("TEXCOORD_0", uv)
    .setIndices(indices)
    .setMaterial(material);
  const mesh = doc.createMesh(name).addPrimitive(prim);
  const scene = doc.getRoot().getDefaultScene() ?? doc.createScene("scene");
  doc.getRoot().setDefaultScene(scene);
  scene.addChild(doc.createNode(name).setMesh(mesh));
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Interpolation linéaire par morceaux dans une table [t, valeur]. */
function profile(table: [number, number][], t: number): number {
  for (let i = 0; i < table.length - 1; i++) {
    const [t0, v0] = table[i]!;
    const [t1, v1] = table[i + 1]!;
    if (t <= t1) return lerp(v0, v1, smooth(Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))));
  }
  return table[table.length - 1]![1];
}

// ───────────────────────── Carte de visite : 85 × 55 mm ─────────────────────────
function buildCard(): Document {
  const doc = new Document();
  const W = 0.085, H = 0.055, T = 0.0004, EPS = 0.00005;
  const paper = doc.createMaterial("base").setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.7).setMetallicFactor(0);
  const print = doc.createMaterial("print").setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.7).setMetallicFactor(0);

  // Tranche et faces du carton (boîte fine, debout, posée sur y = 0)
  const body = new Geo();
  const x = W / 2, z = T / 2;
  const faces: Vec3[][] = [
    [[-x, 0, z], [x, 0, z], [x, H, z], [-x, H, z]], // avant
    [[x, 0, -z], [-x, 0, -z], [-x, H, -z], [x, H, -z]], // arrière
    [[x, 0, z], [x, 0, -z], [x, H, -z], [x, H, z]], // droite
    [[-x, 0, -z], [-x, 0, z], [-x, H, z], [-x, H, -z]], // gauche
    [[-x, H, z], [x, H, z], [x, H, -z], [-x, H, -z]], // dessus
    [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]], // dessous
  ];
  for (const f of faces) {
    const ids = f.map((p) => body.vertex(p));
    body.quad(ids[0]!, ids[1]!, ids[2]!, ids[3]!);
  }
  addMesh(doc, "body", body, paper);

  // Recto : quad face à +Z, UV (0,0) en bas à gauche vu de face
  const recto = new Geo();
  const r = [
    recto.vertex([-x, 0, z + EPS], [0, 0]),
    recto.vertex([x, 0, z + EPS], [1, 0]),
    recto.vertex([x, H, z + EPS], [1, 1]),
    recto.vertex([-x, H, z + EPS], [0, 1]),
  ];
  recto.quad(r[0]!, r[1]!, r[2]!, r[3]!);
  addMesh(doc, "print_zone_recto", recto, print);

  // Verso : quad face à -Z ; vu de derrière, la gauche est en +X
  const verso = new Geo();
  const v = [
    verso.vertex([x, 0, -z - EPS], [0, 0]),
    verso.vertex([-x, 0, -z - EPS], [1, 0]),
    verso.vertex([-x, H, -z - EPS], [1, 1]),
    verso.vertex([x, H, -z - EPS], [0, 1]),
  ];
  verso.quad(v[0]!, v[1]!, v[2]!, v[3]!);
  addMesh(doc, "print_zone_verso", verso, print);
  return doc;
}

// ───────────────────────── Mug 33 cl : Ø 82 mm, hauteur 95 mm ─────────────────────────
function buildMug(): Document {
  const doc = new Document();
  const R = 0.041, H = 0.095, WALL = 0.0035, SEG = 64;
  const ceramic = doc.createMaterial("base").setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.15).setMetallicFactor(0);
  const print = doc.createMaterial("print").setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.15).setMetallicFactor(0);

  // Profil de révolution (rayon, hauteur) : fond, paroi extérieure, lèvre arrondie, paroi intérieure, fond intérieur
  const prof: [number, number][] = [
    [0, 0], [R - 0.004, 0], [R - 0.001, 0.0008], [R, 0.003], [R, H - 0.002],
    [R - 0.0008, H - 0.0004], [R - WALL / 2, H], [R - WALL + 0.0008, H - 0.0004], [R - WALL, H - 0.002],
    [R - WALL, 0.007], [R - WALL - 0.002, 0.005], [0, 0.005],
  ];
  const body = new Geo();
  // Colonnes en sens horaire vu du dessus + lignes qui suivent le profil : faces vers l'extérieur
  body.grid(prof.length, SEG + 1, (row, col) => {
    const a = -(col / SEG) * Math.PI * 2;
    const [rad, y] = prof[row]!;
    return { p: [Math.cos(a) * rad, y, Math.sin(a) * rad] };
  });

  // Anse : tore partiel dans le plan XY, en +X (à droite vu de face)
  const HR = 0.026, TUBE = 0.0055, ARC = 40, RING = 14;
  const cy = H * 0.5;
  body.grid(ARC + 1, RING + 1, (i, j) => {
    const t = lerp(-Math.PI * 0.62, Math.PI * 0.62, i / ARC); // arc ouvert vers le mug
    const phi = -(j / RING) * Math.PI * 2;
    const cx = R - 0.006 + Math.cos(t) * HR * 1.05;
    const yy = cy + Math.sin(t) * HR * 1.25;
    // section du tube, légèrement aplatie
    const nx = Math.cos(t), ny = Math.sin(t);
    return { p: [cx + nx * Math.cos(phi) * TUBE, yy + ny * Math.cos(phi) * TUBE, Math.sin(phi) * TUBE * 1.5] };
  });
  addMesh(doc, "body", body, ceramic);

  // Zone d'impression : bande cylindrique de 200 × 80 mm, centrée à l'opposé de l'anse (-X).
  // Circonférence = 2πR ≈ 257,6 mm → 200 mm couvrent ≈ 279,5° ; les 80° restants entourent l'anse.
  const PW = 0.2, PH = 0.08, RP = R + 0.00012;
  const sweep = PW / R; // angle en radians
  const y0 = (H - PH) / 2;
  const zone = new Geo();
  // u croît de gauche à droite pour un observateur extérieur : de -Z vers +Z en passant par -X.
  zone.grid(2, 49, (row, col) => {
    const u = col / 48;
    const a = Math.PI + sweep / 2 - u * sweep;
    return { p: [Math.cos(a) * RP, y0 + row * PH, Math.sin(a) * RP], uv: [u, row] };
  });
  addMesh(doc, "print_zone_wrap", zone, print);
  return doc;
}

// ───────────────────────── T-shirt : hauteur ≈ 72 cm ─────────────────────────
function buildTshirt(): Document {
  const doc = new Document();
  const fabric = doc
    .createMaterial("base")
    .setBaseColorFactor([1, 1, 1, 1])
    .setRoughnessFactor(0.92)
    .setMetallicFactor(0)
    .setDoubleSided(true);

  const SEG = 48, ROWS = 36, HEIGHT = 0.72;
  // Demi-largeur (X) et demi-profondeur (Z) du torse selon la hauteur normalisée
  const halfW: [number, number][] = [[0, 0.265], [0.25, 0.255], [0.55, 0.262], [0.74, 0.27], [0.86, 0.235], [0.94, 0.15], [1, 0.095]];
  const halfD: [number, number][] = [[0, 0.115], [0.3, 0.118], [0.6, 0.125], [0.8, 0.118], [0.92, 0.085], [1, 0.06]];
  // L'encolure descend plus bas devant que derrière
  const neckDrop = (a: number) => (Math.sin(a) > 0 ? 0.055 : 0.018) * Math.pow(Math.abs(Math.sin(a)), 1.5);

  // Le t-shirt est construit en pièces séparées (devant, dos, deux manches) dont les UV forment un
  // vrai patron à plat, comme celui d'un vêtement : c'est ce patron que le client voit dans le gabarit 2D.
  // Échelle des UV uniforme : 1 unité UV = SHEET mètres, donc le patron est à l'échelle réelle (zone 1600 × 1600 mm).
  const SHEET = 1.6;
  const e = 2.6;
  const torso = (a: number, t: number): Vec3 => {
    const cx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 2 / e);
    const cz = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 2 / e);
    const y = t * HEIGHT - (t > 0.9 ? neckDrop(a) * ((t - 0.9) / 0.1) : 0);
    return [cx * profile(halfW, t), y, cz * profile(halfD, t)];
  };
  const dist = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  const body = new Geo();
  /**
   * Pièce de torse : rangées de points à hauteur t, colonnes de a0 vers a1 (sens qui oriente les faces vers l'extérieur).
   * u = centre de la pièce + abscisse curviligne depuis le milieu de la rangée → la pièce garde sa vraie largeur,
   * qui rétrécit aux épaules : on obtient la silhouette d'un patron.
   */
  const panel = (a0: number, a1: number, uCenter: number, v0: number) => {
    const C = SEG / 2;
    const rows: Vec3[][] = [];
    for (let r = 0; r <= ROWS; r++) rows.push(Array.from({ length: C + 1 }, (_, c) => torso(a0 + ((a1 - a0) * c) / C, r / ROWS)));
    body.grid(ROWS + 1, C + 1, (r, c) => {
      const row = rows[r]!;
      const cum = [0];
      for (let k = 1; k < row.length; k++) cum.push(cum[k - 1]! + dist(row[k]!, row[k - 1]!));
      const mid = cum[C / 2]!;
      const p = row[c]!;
      return { p, uv: [uCenter + (cum[c]! - mid) / SHEET, v0 + p[1] / SHEET] };
    });
  };
  panel(Math.PI, 0, 0.26, 0.06); // devant : vu de face, de la gauche (-X) vers la droite (+X)
  panel(0, -Math.PI, 0.74, 0.06); // dos : vu de dos, de la gauche (+X) vers la droite (-X)

  // Manches : tubes courts inclinés ; dépliées à plat au-dessus des pièces de torse.
  for (const side of [-1, 1]) {
    const SR = 18, SL = 8;
    const sleevePoint = (i: number, j: number): Vec3 => {
      const sl = i / SL;
      const phi = (j / SR) * Math.PI * 2 * side;
      const cxp = side * lerp(0.2, 0.39, sl);
      const cyp = lerp(0.585, 0.5, sl);
      const rad = lerp(0.105, 0.078, sl);
      const tilt = side * 0.42;
      const ry = Math.cos(phi) * rad, rz = Math.sin(phi) * rad * 0.82;
      return [cxp + ry * Math.sin(tilt), cyp + ry * Math.cos(tilt), rz];
    };
    const uCenter = side === -1 ? 0.26 : 0.74;
    const length = Array.from({ length: SL }, (_, i) => dist(sleevePoint(i + 1, 0), sleevePoint(i, 0)));
    body.grid(SL + 1, SR + 1, (i, j) => {
      const ring = Array.from({ length: SR + 1 }, (_, k) => sleevePoint(i, k));
      const cum = [0];
      for (let k = 1; k <= SR; k++) cum.push(cum[k - 1]! + dist(ring[k]!, ring[k - 1]!));
      const along = length.slice(0, i).reduce((x, y) => x + y, 0);
      return { p: ring[j]!, uv: [uCenter + (cum[j]! - cum[SR]! / 2) / SHEET, 0.66 + along / SHEET] };
    });
  }
  addMesh(doc, "body", body, fabric);
  return doc;
}

async function main() {
  const outDir = path.resolve("assets/placeholders");
  await mkdir(outDir, { recursive: true });
  const io = new NodeIO();
  const models: [string, Document][] = [
    ["t-shirt", buildTshirt()],
    ["mug", buildMug()],
    ["carte-de-visite", buildCard()],
  ];
  for (const [name, doc] of models) {
    const glb = await io.writeBinary(doc);
    await writeFile(path.join(outDir, `${name}.glb`), glb);
    console.log(`${name}.glb  ${(glb.byteLength / 1024).toFixed(1)} Ko`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
