/**
 * Éclairage studio pré-calculé (public/env/studio.png, généré par « pnpm env:bake »).
 *
 * Le générer dans le navigateur (PMREM) compilait deux shaders très lourds qui figeaient la page
 * ~1,6 s ; ici on décode une image de 150 Ko en une texture cube préfiltrée, que three.js utilise
 * telle quelle (CompressedCubeTexture marquée isPMREMTexture). Le décodage se fait dans un Web
 * Worker (fil principal libre) ; à défaut (navigateur sans OffscreenCanvas), sur le fil principal.
 */
import * as THREE from "three";
import { decodeEnvironment, type DecodedFace } from "./env-decode";
import { STUDIO_ENV_SIZE } from "./studio-lights";

export const BAKED_ENV_URL = "/env/studio.png";

let pending: Promise<THREE.CompressedCubeTexture> | null = null;

function decodeInWorker(url: string): Promise<DecodedFace[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./env-decoder.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ faces?: DecodedFace[]; error?: string }>) => {
      worker.terminate();
      if (e.data.faces) resolve(e.data.faces);
      else reject(new Error(e.data.error ?? "Décodage de l'éclairage impossible"));
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || "Worker d'éclairage indisponible"));
    };
    worker.postMessage({ url: new URL(url, location.href).href, size: STUDIO_ENV_SIZE });
  });
}

async function decodeOnMainThread(url: string): Promise<DecodedFace[]> {
  const blob = await (await fetch(url)).blob();
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return decodeEnvironment(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, STUDIO_ENV_SIZE);
}

async function load(url: string): Promise<THREE.CompressedCubeTexture> {
  const canUseWorker = typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";
  const faces = canUseWorker ? await decodeInWorker(url).catch(() => decodeOnMainThread(url)) : await decodeOnMainThread(url);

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
  pending ??= load(BAKED_ENV_URL).catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}
