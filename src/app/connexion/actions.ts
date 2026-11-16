"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { loginSchema } from "@/lib/schemas/auth";

export interface LoginState {
  error?: string;
}

/** N'accepte que des chemins internes à /admin (pas de redirection ouverte). */
function safeCallback(value: FormDataEntryValue | null): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/admin") && !v.startsWith("//") ? v : "/admin";
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: "Email ou mot de passe invalide." };

  try {
    await signIn("credentials", { ...parsed.data, redirectTo: safeCallback(formData.get("callbackUrl")) });
    return {};
  } catch (error) {
    if (error instanceof AuthError) {
      if ((error as AuthError & { code?: string }).code === "too_many_attempts") {
        return { error: "Trop de tentatives. Réessayez dans quelques minutes." };
      }
      return { error: "Email ou mot de passe incorrect." };
    }
    throw error; // la redirection après succès passe par une exception NEXT_REDIRECT
  }
}
