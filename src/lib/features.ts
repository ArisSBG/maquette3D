/**
 * Fonctions activables du site. Désactivées pour le moment (décision du 25/11/2026) :
 * le site sert à créer, partager et récupérer des maquettes, sans prix ni devis.
 * Les données (prix de base, options, paliers, demandes) restent en base : repasser à `true`
 * réaffiche tout sans migration.
 */
export const FEATURES = {
  /** Prix indicatifs : catalogue, configurateur, fiches maquette, back office */
  pricing: false,
  /** Demandes de devis et WhatsApp */
  quotes: false,
} as const;
