/**
 * Polices proposées pour les textes (liste fermée, auto-hébergée par next/font : aucune requête vers Google
 * côté client, compatible CSP). Chaque police n'est téléchargée que lorsqu'un texte l'utilise.
 */
import { Bebas_Neue, Montserrat, Oswald, Pacifico, Playfair_Display, Poppins, Roboto } from "next/font/google";
import type { FONT_FAMILIES } from "@/lib/schemas/mockup-config";

const montserrat = Montserrat({ subsets: ["latin"], weight: ["500", "700"], style: ["normal", "italic"], display: "swap", preload: false });
const poppins = Poppins({ subsets: ["latin"], weight: ["500", "700"], style: ["normal", "italic"], display: "swap", preload: false });
const roboto = Roboto({ subsets: ["latin"], weight: ["500", "700"], style: ["normal", "italic"], display: "swap", preload: false });
const oswald = Oswald({ subsets: ["latin"], weight: ["500", "700"], display: "swap", preload: false });
const playfair = Playfair_Display({ subsets: ["latin"], weight: ["500", "700"], style: ["normal", "italic"], display: "swap", preload: false });
const bebas = Bebas_Neue({ subsets: ["latin"], weight: "400", display: "swap", preload: false });
const pacifico = Pacifico({ subsets: ["latin"], weight: "400", display: "swap", preload: false });

/** Nom affiché → famille CSS réelle générée par next/font. */
export const FONT_CSS_FAMILIES: Record<(typeof FONT_FAMILIES)[number], string> = {
  Montserrat: montserrat.style.fontFamily,
  Poppins: poppins.style.fontFamily,
  Roboto: roboto.style.fontFamily,
  Oswald: oswald.style.fontFamily,
  "Playfair Display": playfair.style.fontFamily,
  "Bebas Neue": bebas.style.fontFamily,
  Pacifico: pacifico.style.fontFamily,
};
