/**
 * Décodage de l'éclairage pré-calculé (format décrit dans scripts/bake-environment.mjs) :
 * octets RGBA de l'image → faces de la texture cube en demi-flottants, niveau par niveau.
 * Sans three.js ni DOM : utilisable dans un Web Worker (env-decoder.worker.ts).
 */

export interface DecodedFace {
  width: number;
  height: number;
  mipmaps: { data: Uint16Array; width: number; height: number }[];
}

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

/** Float32 → Float16 (bits), arrondi au plus proche ; valeurs positives seulement ici. */
function toHalf(value: number): number {
  f32[0] = value;
  const x = u32[0]!;
  const sign = (x >>> 16) & 0x8000;
  const exp = (x >>> 23) & 0xff;
  let mant = x & 0x7fffff;
  if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0);
  const e = exp - 127 + 15;
  if (e >= 0x1f) return sign | 0x7c00; // trop grand : infini
  if (e <= 0) {
    if (e < -10) return sign; // trop petit : zéro
    mant = (mant | 0x800000) >> (1 - e);
    return sign | ((mant + 0x1000) >> 13);
  }
  return sign | ((e << 10) + ((mant + 0x1000) >> 13));
}

/** Facteurs 2^(e-128)/256 pour chaque exposant possible (évite un Math.pow par pixel). */
const SCALE = Array.from({ length: 256 }, (_, e) => 2 ** (e - 128) / 256);

export function decodeEnvironment(rgba: Uint8ClampedArray, imageWidth: number, imageHeight: number, size: number): DecodedFace[] {
  const levels: number[] = [];
  for (let w = size; w >= 8; w >>= 1) levels.push(w);
  const rowsPerFace = levels.reduce((a, w) => a + w, 0);
  if (imageWidth !== size * 2 || imageHeight !== rowsPerFace * 6) throw new Error("Environnement pré-calculé : dimensions inattendues");

  const ONE = 0x3c00; // 1.0 en demi-flottant (alpha)
  const faces: DecodedFace[] = [];
  for (let face = 0; face < 6; face++) {
    let row = face * rowsPerFace;
    const mipmaps = levels.map((w) => {
      const data = new Uint16Array(w * w * 4);
      for (let y = 0; y < w; y++, row++) {
        const base = row * imageWidth;
        for (let x = 0; x < w; x++) {
          const m = (base + x) * 4;
          const e = rgba[(base + size + x) * 4]!;
          const o = (y * w + x) * 4;
          data[o + 3] = ONE;
          if (e === 0) continue;
          const f = SCALE[e]!;
          data[o] = toHalf((rgba[m]! + 0.5) * f);
          data[o + 1] = toHalf((rgba[m + 1]! + 0.5) * f);
          data[o + 2] = toHalf((rgba[m + 2]! + 0.5) * f);
        }
      }
      return { data, width: w, height: w };
    });
    faces.push({ width: size, height: size, mipmaps });
  }
  return faces;
}
