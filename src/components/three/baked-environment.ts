/**
 * Éclairage studio pré-calculé (public/env/studio.png, généré par « pnpm env:bake »).
 *
 * Le générer dans le navigateur (PMREM) compilait deux shaders très lourds qui figeaient la page
 * ~1,6 s ; ici on ne fait que décoder une image de 150 Ko en une texture cube préfiltrée, que
 * three.js utilise telle quelle (CompressedCubeTexture marquée isPMREMTexture).
 * Format décrit dans scripts/bake-environment.mjs.
 */
import * as THREE from "three";
import { STUDIO_ENV_SIZE } from "./studio-lights";

export const BAKED_ENV_URL = "/env/studio.png";

let pending: Promise<THREE.CompressedCubeTexture> | null = null;

async function decode(url: string): Promise<THREE.CompressedCubeTexture> {
  const blob = await (await fetch(url)).blob();
  // Aucune conversion : les octets sont des données (RGBE), pas des couleurs.
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

  const size = STUDIO_ENV_SIZE;
  const levels: number[] = [];
  for (let w = size; w >= 8; w >>= 1) levels.push(w);
  const rowsPerFace = levels.reduce((a, w) => a + w, 0);
  const stride = canvas.width; // = 2 × size (mantisses | exposants)
  if (stride !== size * 2 || canvas.height !== rowsPerFace * 6) throw new Error("Environnement pré-calculé : dimensions inattendues");

  const toHalf = THREE.DataUtils.toHalfFloat;
  const faces = [];
  for (let face = 0; face < 6; face++) {
    let row = face * rowsPerFace;
    const mipmaps = levels.map((w) => {
      const data = new Uint16Array(w * w * 4);
      for (let y = 0; y < w; y++, row++) {
        for (let x = 0; x < w; x++) {
          const m = (row * stride + x) * 4;
          const e = rgba[(row * stride + size + x) * 4]!;
          const o = (y * w + x) * 4;
          if (e === 0) {
            data[o + 3] = 0x3c00; // alpha 1
            continue;
          }
          const f = 2 ** (e - 128) / 256;
          data[o] = toHalf((rgba[m]! + 0.5) * f);
          data[o + 1] = toHalf((rgba[m + 1]! + 0.5) * f);
          data[o + 2] = toHalf((rgba[m + 2]! + 0.5) * f);
          data[o + 3] = 0x3c00;
        }
      }
      return { data, width: w, height: w };
    });
    faces.push({ width: size, height: size, mipmaps });
  }

  const texture = new THREE.CompressedCubeTexture(
    faces as unknown as THREE.CompressedTexture[],
    // Données non compressées : three.js accepte RGBAFormat sur ce type (voir uploadCubeTexture).
    THREE.RGBAFormat as unknown as THREE.CompressedPixelFormat,
    THREE.HalfFloatType,
  );
  texture.name = "PMREM.baked";
  (texture as unknown as { isPMREMTexture: boolean }).isPMREMTexture = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Texture partagée par toutes les scènes de la session (une seule page 3D à la fois). */
export function loadBakedEnvironment(): Promise<THREE.CompressedCubeTexture> {
  pending ??= decode(BAKED_ENV_URL).catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}
