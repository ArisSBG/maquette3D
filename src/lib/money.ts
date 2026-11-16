/**
 * Formatage des prix en FCFA, sans décimales : « 12 500 FCFA ».
 * On n'utilise pas Intl directement pour l'espace : selon les moteurs,
 * fr-FR produit une espace fine insécable (U+202F) ou une espace insécable (U+00A0).
 * On normalise sur U+00A0 pour un rendu identique serveur / navigateur.
 */
const formatter = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0, minimumFractionDigits: 0 });

export function formatFcfa(amount: number): string {
  if (!Number.isFinite(amount)) throw new RangeError("Montant invalide");
  const rounded = Math.round(amount);
  const digits = formatter.format(rounded).replace(/[  \s]/g, " ");
  return `${digits} FCFA`;
}
