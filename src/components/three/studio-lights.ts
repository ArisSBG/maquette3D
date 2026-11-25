// Éclairage studio procédural, partagé par la scène (studio-canvas.tsx) et par le pré-calcul
// (scripts/bake-environment.mjs). Modifier ces valeurs impose de relancer « pnpm env:bake ».
// TypeScript sans syntaxe propre à TS : Node le lit tel quel (suppression des types natifs).

/** Fond de la scène d'éclairage (ce que reflètent les surfaces hors des panneaux lumineux) */
export const STUDIO_BACKGROUND = "#20242c";

/** Résolution d'une face de la carte d'environnement pré-calculée (256 : minimum imposé par three.js) */
export const STUDIO_ENV_SIZE = 256;

/** Panneaux lumineux rectangulaires, tous orientés vers le produit (origine). */
export const STUDIO_LIGHTFORMERS = [
  // Grande boîte à lumière au-dessus
  { intensity: 3.2, position: [0, 4, 0], scale: [8, 8, 1] },
  // Lumière principale, face avant gauche
  { intensity: 2.4, position: [-4, 2, 4], scale: [5, 4, 1] },
  // Débouchage à droite
  { intensity: 1.2, position: [5, 1, 2], scale: [4, 4, 1] },
  // Contre-jour pour détacher la silhouette
  { intensity: 1.6, position: [0, 2, -5], scale: [6, 3, 1] },
  // Sol clair : remonte de la lumière sous le produit
  { intensity: 0.5, position: [0, -3, 0], scale: [10, 10, 1] },
];
