/**
 * Configuration d'une maquette (v2), partagée navigateur / serveur / worker.
 * Toutes les positions sont en MILLIMÈTRES dans le repère de la zone d'impression :
 * origine en haut à gauche de la zone, x vers la droite, y vers le bas ; (xMm, yMm) = centre du calque.
 * Indépendant de l'écran : c'est ce qui permet d'imprimer exactement ce que le client a vu.
 */
import { z } from "zod";

export const FONT_FAMILIES = ["Montserrat", "Poppins", "Roboto", "Oswald", "Playfair Display", "Bebas Neue", "Pacifico"] as const;
export const fontFamilySchema = z.enum(FONT_FAMILIES);

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Couleur hexadécimale attendue (#RRGGBB)");
const mm = z.number().finite().min(-5000).max(5000);

const baseLayer = {
  id: z.string().min(1).max(40),
  xMm: mm,
  yMm: mm,
  rotationDeg: z.number().finite().min(-360).max(360).default(0),
  opacity: z.number().min(0).max(1).default(1),
};

export const imageLayerSchema = z.object({
  ...baseLayer,
  kind: z.literal("image"),
  /** Identifiant de l'upload (serveur). Absent tant que le fichier n'est pas encore envoyé. */
  uploadId: z.string().max(40).optional(),
  name: z.string().max(200).default("logo"),
  wMm: z.number().positive().max(5000),
  hMm: z.number().positive().max(5000),
  /** Dimensions en pixels de l'image source (pour le calcul du DPI effectif) */
  pxW: z.number().int().positive().max(20000),
  pxH: z.number().int().positive().max(20000),
  flipX: z.boolean().default(false),
});

export const textLayerSchema = z.object({
  ...baseLayer,
  kind: z.literal("text"),
  text: z.string().min(1).max(300),
  font: fontFamilySchema.default("Montserrat"),
  /** Hauteur du corps en mm (≈ taille d'impression lisible, indépendante de l'écran) */
  sizeMm: z.number().positive().max(1000),
  color: hex,
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
  align: z.enum(["left", "center", "right"]).default("center"),
});

export const layerSchema = z.discriminatedUnion("kind", [imageLayerSchema, textLayerSchema]);
export type Layer = z.infer<typeof layerSchema>;
export type ImageLayer = z.infer<typeof imageLayerSchema>;
export type TextLayer = z.infer<typeof textLayerSchema>;

export const zoneDesignSchema = z.object({
  layers: z.array(layerSchema).max(30),
  /** Couleur de fond imprimée (zones UV de papeterie) ; absent = transparent */
  background: hex.optional(),
});
export type ZoneDesign = z.infer<typeof zoneDesignSchema>;

export const mockupConfigSchema = z.object({
  v: z.literal(2),
  colorId: z.string().nullable(),
  options: z.record(z.string(), z.string()).default({}),
  quantity: z.number().int().positive().max(1_000_000),
  zones: z.record(z.string(), zoneDesignSchema).default({}),
});
export type MockupConfig = z.infer<typeof mockupConfigSchema>;

/** Zone d'impression telle que le configurateur la reçoit. */
export interface PrintZoneSpec {
  slug: string;
  name: string;
  meshName: string;
  method: "UV" | "DECAL";
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  safeMarginMm: number;
  targetDpi: number;
  surcharge: number;
}

/** DPI effectif d'une image à sa taille d'impression : pixels / pouces. */
export function effectiveDpi(layer: Pick<ImageLayer, "pxW" | "pxH" | "wMm" | "hMm">): number {
  const dpiX = layer.pxW / (layer.wMm / 25.4);
  const dpiY = layer.pxH / (layer.hMm / 25.4);
  return Math.round(Math.min(dpiX, dpiY));
}

export type DpiLevel = "ok" | "warning" | "error";

/** Seuils : < 150 DPI flou visible à l'impression, < 250 DPI acceptable sur textile seulement. */
export function dpiLevel(dpi: number): DpiLevel {
  if (dpi < 150) return "error";
  if (dpi < 250) return "warning";
  return "ok";
}
