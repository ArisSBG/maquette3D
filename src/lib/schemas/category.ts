/** Validation des catégories du back office (partagée formulaire / Server Actions). */
import { z } from "zod";

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Nom trop court").max(60),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "2 caractères minimum")
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lettres minuscules, chiffres et tirets uniquement"),
  description: z.string().trim().max(300).optional().transform((v) => v || null),
  active: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
});
export type CategoryInput = z.infer<typeof categorySchema>;
