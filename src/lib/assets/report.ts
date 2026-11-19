import { z } from "zod";

export const alertSchema = z.object({
  level: z.enum(["info", "warning", "error"]),
  code: z.string(),
  message: z.string(),
});
export type AssetAlert = z.infer<typeof alertSchema>;

export const printZoneMeshSchema = z.object({
  meshName: z.string(),
  slug: z.string(),
  triangles: z.number().int(),
  hasUv: z.boolean(),
  uvInUnitRange: z.boolean(),
  /** Taille de la boîte englobante du mesh, en mm (1 unité = 1 m) */
  sizeMm: z.tuple([z.number(), z.number(), z.number()]),
  /** Taille imprimée estimée (mm) : longueur réelle couverte par U et par V (fonctionne aussi sur surface courbe) */
  printMm: z.tuple([z.number(), z.number()]).optional(),
});
export type PrintZoneMesh = z.infer<typeof printZoneMeshSchema>;

export const modelStatsSchema = z.object({
  bytes: z.number().int(),
  triangles: z.number().int(),
  vertices: z.number().int(),
  meshes: z.array(z.string()),
  materials: z.array(z.string()),
  textures: z.array(z.object({ name: z.string(), mime: z.string(), width: z.number(), height: z.number(), bytes: z.number() })),
  /** Boîte englobante en mètres */
  bounds: z.object({ min: z.tuple([z.number(), z.number(), z.number()]), max: z.tuple([z.number(), z.number(), z.number()]) }),
  printZones: z.array(printZoneMeshSchema),
  /** Toutes les surfaces avec UV (zones possibles), y compris les print_zone_* ; absent des anciens rapports */
  uvSurfaces: z.array(printZoneMeshSchema).default([]),
});
export type ModelStats = z.infer<typeof modelStatsSchema>;

/** Rapport affiché dans l'admin après l'upload d'un GLB, stocké dans Asset.meta. */
export const optimizeReportSchema = z.object({
  before: modelStatsSchema,
  after: modelStatsSchema,
  simplified: z.boolean(),
  textureSize: z.number().int(),
  alerts: z.array(alertSchema),
  /** Faux si une alerte de niveau « error » empêche la publication */
  publishable: z.boolean(),
  durationMs: z.number(),
});
export type OptimizeReport = z.infer<typeof optimizeReportSchema>;
