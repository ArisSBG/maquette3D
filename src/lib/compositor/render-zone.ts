/**
 * Compositeur de zone : dessine les calques d'une zone dans un contexte Canvas 2D.
 * Même code dans le navigateur (texture 3D, gabarit 2D) et, plus tard, dans le worker
 * (@napi-rs/canvas, fichier d'impression 300 DPI) : l'aperçu et l'impression ne peuvent pas diverger.
 *
 * Le contexte reçu couvre exactement la zone (largeur = widthMm × pxPerMm).
 */
import type { ImageLayer, Layer, TextLayer, ZoneDesign } from "@/lib/schemas/mockup-config";

/** Sous-ensemble de CanvasRenderingContext2D commun au navigateur et à @napi-rs/canvas. */
export type Ctx2D = Pick<
  CanvasRenderingContext2D,
  | "save"
  | "restore"
  | "translate"
  | "rotate"
  | "scale"
  | "drawImage"
  | "fillText"
  | "measureText"
  | "fillRect"
  | "clearRect"
  | "globalAlpha"
  | "fillStyle"
  | "font"
  | "textAlign"
  | "textBaseline"
  | "imageSmoothingEnabled"
  | "imageSmoothingQuality"
>;

/** Image décodée (HTMLImageElement, ImageBitmap, canvas, ou Image de @napi-rs/canvas). */
export type DrawableImage = CanvasImageSource;

export interface RenderZoneOptions {
  ctx: Ctx2D;
  design: ZoneDesign | undefined;
  widthMm: number;
  heightMm: number;
  pxPerMm: number;
  /** Image chargée pour chaque calque image (clé : id du calque) */
  images: ReadonlyMap<string, DrawableImage>;
  /** Fond transparent (texture 3D) ou couleur de fond imprimée */
  clear?: boolean;
  /**
   * Patron déplié en miroir (UV retournées par l'outil 3D) : chaque élément est dessiné retourné dans la
   * texture pour se lire à l'endroit sur le produit. Jamais pour un fichier d'impression.
   */
  mirror?: boolean;
}

const deg = Math.PI / 180;

export function textLines(layer: TextLayer): string[] {
  return layer.text.split(/\r?\n/);
}

/** Interligne relatif au corps du texte. */
export const LINE_HEIGHT = 1.2;

/**
 * Noms CSS réels des polices. Dans le navigateur, next/font renomme les familles (ex. « __Poppins_ab12 ») :
 * le configurateur enregistre ici la correspondance. Le worker garde les noms d'origine.
 */
const fontFamilyMap = new Map<string, string>();
export function registerFontFamilies(map: Record<string, string>) {
  for (const [k, v] of Object.entries(map)) fontFamilyMap.set(k, v);
}

export function fontString(layer: TextLayer, pxPerMm: number): string {
  const px = Math.max(1, layer.sizeMm * pxPerMm);
  const family = fontFamilyMap.get(layer.font) ?? `"${layer.font}"`;
  return `${layer.italic ? "italic " : ""}${layer.bold ? "700" : "500"} ${px}px ${family}, sans-serif`;
}

/** Boîte d'un texte en mm (pour les poignées de sélection et le magnétisme). */
export function measureTextLayer(ctx: Pick<CanvasRenderingContext2D, "font" | "measureText">, layer: TextLayer): { wMm: number; hMm: number } {
  const scale = 10; // mesure à 10 px/mm pour la précision
  ctx.font = fontString(layer, scale);
  const lines = textLines(layer);
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  return { wMm: widest / scale, hMm: layer.sizeMm * LINE_HEIGHT * lines.length };
}

function drawImageLayer(ctx: Ctx2D, layer: ImageLayer, pxPerMm: number, image: DrawableImage | undefined) {
  if (!image) return;
  const w = layer.wMm * pxPerMm;
  const h = layer.hMm * pxPerMm;
  if (layer.flipX) ctx.scale(-1, 1);
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
}

function drawTextLayer(ctx: Ctx2D, layer: TextLayer, pxPerMm: number) {
  const lines = textLines(layer);
  const lineH = layer.sizeMm * LINE_HEIGHT * pxPerMm;
  ctx.font = fontString(layer, pxPerMm);
  ctx.fillStyle = layer.color;
  ctx.textBaseline = "middle";
  ctx.textAlign = layer.align;
  // Les lignes sont centrées verticalement autour du point (xMm, yMm).
  let width = 0;
  for (const l of lines) width = Math.max(width, ctx.measureText(l).width);
  const x = layer.align === "left" ? -width / 2 : layer.align === "right" ? width / 2 : 0;
  const top = -((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => ctx.fillText(line, x, top + i * lineH));
}

export function renderZone({ ctx, design, widthMm, heightMm, pxPerMm, images, clear = true, mirror = false }: RenderZoneOptions): void {
  const W = widthMm * pxPerMm;
  const H = heightMm * pxPerMm;
  if (clear) ctx.clearRect(0, 0, W, H);
  if (design?.background) {
    ctx.fillStyle = design.background;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  for (const layer of design?.layers ?? []) {
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.translate(layer.xMm * pxPerMm, layer.yMm * pxPerMm);
    ctx.rotate(layer.rotationDeg * deg);
    if (mirror) ctx.scale(-1, 1);
    drawLayer(ctx, layer, pxPerMm, images);
    ctx.restore();
  }
}

function drawLayer(ctx: Ctx2D, layer: Layer, pxPerMm: number, images: ReadonlyMap<string, DrawableImage>) {
  if (layer.kind === "image") drawImageLayer(ctx, layer, pxPerMm, images.get(layer.id));
  else drawTextLayer(ctx, layer, pxPerMm);
}

/**
 * Taille en pixels d'une texture de zone : côté long = maxSide, proportions de la zone conservées.
 */
export function zoneTextureSize(widthMm: number, heightMm: number, maxSide: number) {
  const pxPerMm = maxSide / Math.max(widthMm, heightMm);
  return { width: Math.round(widthMm * pxPerMm), height: Math.round(heightMm * pxPerMm), pxPerMm };
}
