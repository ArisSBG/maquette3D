import "server-only";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import { can, type Action, type Actor } from "@/lib/permissions";
import { db } from "@/server/db";

export interface StaffUser extends Actor {
  name: string;
  email: string;
}

/**
 * Utilisateur staff courant, relu en base à chaque requête : un compte désactivé
 * ou rétrogradé perd ses droits immédiatement, même si son JWT est encore valide.
 */
export const getStaffUser = cache(async (): Promise<StaffUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, role: true, name: true, email: true, active: true },
  });
  if (!user || !user.active) return null;
  return { id: user.id, role: user.role, name: user.name, email: user.email };
});

/** Pour les pages admin : redirige vers la connexion, ou 403 si l'action est interdite. */
export async function requirePage(action: Action): Promise<StaffUser> {
  const user = await getStaffUser();
  if (!user) redirect("/connexion");
  if (!can(user, action)) forbidden();
  return user;
}

export class AuthorizationError extends Error {
  constructor(message = "Action non autorisée") {
    super(message);
    this.name = "AuthorizationError";
  }
}

/** Pour les Server Actions et routes API admin : lève une erreur au lieu de rediriger. */
export async function requireAction(action: Action): Promise<StaffUser> {
  const user = await getStaffUser();
  if (!user || !can(user, action)) throw new AuthorizationError();
  return user;
}
