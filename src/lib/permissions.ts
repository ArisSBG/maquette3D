/**
 * Permissions du back office. Vérifiées CÔTÉ SERVEUR dans chaque page, action
 * et route admin (le masquage dans l'interface n'est qu'un confort).
 *
 * - WORKER : maquettes et devis (lecture des produits pour le contexte)
 * - OWNER  : tout, sauf la gestion des comptes ROOT
 * - ROOT   : tout
 */
import type { Role } from "@/lib/schemas/enums";

export type Action =
  | "dashboard.view"
  | "mockup.view"
  | "mockup.update"
  | "mockup.download"
  | "quote.view"
  | "quote.update"
  | "product.view"
  | "product.write"
  | "category.write"
  | "pricing.write"
  | "watermark.write"
  | "settings.write"
  | "user.view"
  | "user.write"
  | "audit.view";

const WORKER_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  "dashboard.view",
  "mockup.view",
  "mockup.update",
  "mockup.download",
  "quote.view",
  "quote.update",
  "product.view",
]);

export interface Actor {
  id: string;
  role: Role;
}

/** L'acteur peut-il effectuer cette action (hors règles sur une cible précise) ? */
export function can(actor: Actor | null | undefined, action: Action): boolean {
  if (!actor) return false;
  switch (actor.role) {
    case "ROOT":
    case "OWNER":
      return true;
    case "WORKER":
      return WORKER_ACTIONS.has(action);
    default:
      return false;
  }
}

/**
 * Peut-on créer / modifier / désactiver un compte de ce rôle ?
 * Un OWNER ne touche jamais à un ROOT et ne peut pas attribuer le rôle ROOT.
 * Personne ne peut modifier son propre rôle (évite de se retirer l'accès par erreur).
 */
export function canManageUser(actor: Actor | null | undefined, target: { id?: string; role: Role }, nextRole?: Role): boolean {
  if (!actor || !can(actor, "user.write")) return false;
  if (target.id && target.id === actor.id && nextRole && nextRole !== target.role) return false;
  if (actor.role === "ROOT") return true;
  if (target.role === "ROOT" || nextRole === "ROOT") return false;
  return true;
}

/** Rôles que l'acteur peut attribuer. */
export function assignableRoles(actor: Actor | null | undefined): Role[] {
  if (!actor || !can(actor, "user.write")) return [];
  return actor.role === "ROOT" ? ["ROOT", "OWNER", "WORKER"] : ["OWNER", "WORKER"];
}
