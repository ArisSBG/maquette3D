/** Validation des formulaires produit du back office (partagée formulaire / Server Actions). */
import { z } from "zod";

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "2 caractères minimum")
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lettres minuscules, chiffres et tirets uniquement");

const fcfa = z.coerce.number({ error: "Montant invalide" }).int("Montant sans décimales").min(0).max(100_000_000);

export const productGeneralSchema = z.object({
  name: z.string().trim().min(2, "Nom trop court").max(120),
  slug,
  categoryId: z.string().min(1, "Choisissez une catégorie"),
  description: z.string().trim().max(2000).optional().transform((v) => v || null),
  basePrice: fcfa,
  minQuantity: z.coerce.number().int().min(1).max(1_000_000),
});
export type ProductGeneralInput = z.infer<typeof productGeneralSchema>;

export const zoneSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9_]+$/, "Lettres minuscules, chiffres et _ uniquement");

export const printZoneSchema = z.object({
  id: z.string().optional(),
  slug: zoneSlugSchema,
  name: z.string().trim().min(1, "Nom requis").max(60),
  meshName: z.string().trim().min(1, "Choisissez un mesh").max(120),
  method: z.enum(["UV", "DECAL"]),
  widthMm: z.coerce.number().positive("Largeur > 0").max(5000),
  heightMm: z.coerce.number().positive("Hauteur > 0").max(5000),
  targetDpi: z.coerce.number().int().min(72).max(1200).default(300),
  bleedMm: z.coerce.number().min(0).max(50).default(0),
  safeMarginMm: z.coerce.number().min(0).max(200).default(0),
  surcharge: fcfa.default(0),
});
export type PrintZoneInput = z.infer<typeof printZoneSchema>;

export const productColorSchema = z.object({
  name: z.string().trim().min(1, "Nom requis").max(60),
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Couleur #RRGGBB").transform((v) => v.toUpperCase()),
});

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
