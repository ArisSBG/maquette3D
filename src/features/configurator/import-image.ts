"use client";

/**
 * Lecture d'un logo choisi par le client, dans le navigateur.
 * Le vrai type est déterminé par les premiers octets (jamais par l'extension).
 * Le fichier sera revérifié par le serveur à l'envoi (taille, type, SVG assaini).
 */

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
/** Côté maximal de l'image gardée en mémoire pour l'affichage (le DPI est calculé sur l'original). */
const MAX_DISPLAY_SIDE = 4096;

export type ImportedKind = "png" | "jpeg" | "svg" | "webp" | "pdf";

export interface ImportedImage {
  image: ImageBitmap | HTMLImageElement;
  url: string;
  /** Dimensions de l'image d'origine */
  pxW: number;
  pxH: number;
  kind: ImportedKind;
  /** Fichier envoyé au serveur : l'original pour PNG/JPG/WebP, un PNG rasterisé pour un SVG */
  uploadBlob: Blob;
}

export class ImportError extends Error {}

export async function sniffKind(file: Blob): Promise<ImportedKind | null> {
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  const ascii = new TextDecoder("latin1").decode(head).trimStart().toLowerCase();
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "png";
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (ascii.startsWith("riff") && ascii.slice(8, 12) === "webp") return "webp";
  if (ascii.startsWith("%pdf")) return "pdf";
  if (ascii.startsWith("<svg") || (ascii.startsWith("<?xml") && ascii.includes("<svg"))) return "svg";
  return null;
}

export async function importImage(file: File): Promise<ImportedImage> {
  if (file.size > MAX_UPLOAD_BYTES) throw new ImportError("Fichier trop lourd : 15 Mo maximum.");
  const kind = await sniffKind(file);
  if (!kind) throw new ImportError("Format non reconnu. Formats acceptés : PNG, JPG, SVG ou PDF.");
  if (kind === "pdf") {
    throw new ImportError("Les PDF seront convertis par notre serveur : cette étape n'est pas encore disponible. Exportez votre logo en PNG ou SVG.");
  }

  const url = URL.createObjectURL(file);
  try {
    if (kind === "svg") return { ...(await rasterizeSvg(url)), url, kind };

    const bitmap = await createImageBitmap(file);
    const pxW = bitmap.width;
    const pxH = bitmap.height;
    const longest = Math.max(pxW, pxH);
    if (longest <= MAX_DISPLAY_SIDE) return { image: bitmap, url, pxW, pxH, kind, uploadBlob: file };
    // Réduit pour la mémoire GPU (un logo de 6000 px pèserait 144 Mo non compressé).
    const k = MAX_DISPLAY_SIDE / longest;
    const small = await createImageBitmap(bitmap, { resizeWidth: Math.round(pxW * k), resizeHeight: Math.round(pxH * k), resizeQuality: "high" });
    bitmap.close();
    return { image: small, url, pxW, pxH, kind, uploadBlob: file };
  } catch (error) {
    URL.revokeObjectURL(url);
    if (error instanceof ImportError) throw error;
    throw new ImportError("Impossible de lire cette image. Vérifiez le fichier ou essayez un autre format.");
  }
}

/** Côté long d'un SVG rasterisé : 4000 px ≈ 340 mm à 300 DPI. */
const SVG_RASTER_SIDE = 4000;

/**
 * SVG : rasterisé dans le navigateur en PNG de 4000 px de côté long.
 * Un SVG affiché via <img> ne peut exécuter aucun script ; seul le PNG obtenu part au serveur,
 * qui n'a donc jamais à stocker ni servir de SVG (pas de risque de script embarqué).
 */
async function rasterizeSvg(url: string): Promise<{ image: ImageBitmap; pxW: number; pxH: number; uploadBlob: Blob }> {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  const w0 = img.naturalWidth || 1000;
  const h0 = img.naturalHeight || 1000;
  const k = SVG_RASTER_SIDE / Math.max(w0, h0);
  const w = Math.round(w0 * k);
  const h = Math.round(h0 * k);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ImportError("Impossible de lire ce SVG.");
  ctx.drawImage(img, 0, 0, w, h);
  const uploadBlob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new ImportError("Impossible de convertir ce SVG."))), "image/png"));
  // Version réduite pour l'affichage (mémoire GPU)
  const image = await createImageBitmap(canvas, { resizeWidth: Math.round(w / 2), resizeHeight: Math.round(h / 2), resizeQuality: "high" });
  canvas.width = canvas.height = 0;
  return { image, pxW: w, pxH: h, uploadBlob };
}
