import { z } from "zod";

export const loginSchema = z.object({
  email: z.email("Adresse email invalide").trim().toLowerCase().max(200),
  password: z.string().min(1, "Mot de passe requis").max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;
