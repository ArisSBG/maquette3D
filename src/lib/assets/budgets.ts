/** Budgets de performance d'un modèle 3D (voir .claude/skills/r3f-product-mockup). */
export const MODEL_BUDGET = {
  maxTriangles: 50_000,
  maxBytes: 3 * 1024 * 1024,
  textureSize: 2048,
  textureSizeMobile: 1024,
  /** Taille maximale d'un GLB source accepté à l'upload admin. */
  maxSourceBytes: 60 * 1024 * 1024,
} as const;

export const PRINT_ZONE_PREFIX = "print_zone_";
/** Le matériau recoloriable (couleur du support) porte ce nom ou commence par lui. */
export const BASE_MATERIAL_PREFIX = "base";
