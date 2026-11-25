/// <reference lib="webworker" />
/**
 * Décode l'éclairage pré-calculé hors du fil principal : téléchargement, décodage PNG et
 * conversion en demi-flottants (~0,4 s sur un téléphone moyen) ne bloquent plus la page.
 * Les tableaux sont transférés (pas copiés) au fil principal.
 */
import { decodeEnvironment } from "./env-decode";

self.onmessage = async (event: MessageEvent<{ url: string; size: number }>) => {
  try {
    const { url, size } = event.data;
    const blob = await (await fetch(url)).blob();
    const bitmap = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const faces = decodeEnvironment(data, canvas.width, canvas.height, size);
    const transfer = faces.flatMap((f) => f.mipmaps.map((m) => m.data.buffer));
    (self as unknown as Worker).postMessage({ faces }, transfer);
  } catch (e) {
    (self as unknown as Worker).postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};
