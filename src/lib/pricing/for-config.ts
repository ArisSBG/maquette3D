/**
 * Prix d'une configuration de maquette : même calcul dans le navigateur (affichage)
 * et sur le serveur (valeur enregistrée, qui fait foi).
 */
import type { MockupConfig } from "@/lib/schemas/mockup-config";
import { computePrice, type PriceBreakdown, type PricingTiers } from "./compute";

export interface PricedProduct {
  basePrice: number;
  minQuantity: number;
  tiers: PricingTiers;
  setupFee: number;
  zones: { slug: string; surcharge: number }[];
  options: { code: string; values: { id: string; priceModifier: number; priceMultiplier: number | null }[] }[];
}

export function priceForConfig(product: PricedProduct, config: Pick<MockupConfig, "options" | "quantity" | "zones">): PriceBreakdown {
  const options = product.options.flatMap((o) => {
    const v = o.values.find((x) => x.id === config.options[o.code]);
    return v ? [{ priceModifier: v.priceModifier, priceMultiplier: v.priceMultiplier }] : [];
  });
  // Seules les zones qui portent au moins un élément sont facturées.
  const zoneSurcharges = product.zones.filter((z) => (config.zones[z.slug]?.layers.length ?? 0) > 0).map((z) => z.surcharge);
  return computePrice({
    basePrice: product.basePrice,
    minQuantity: product.minQuantity,
    quantity: config.quantity,
    tiers: product.tiers,
    setupFee: product.setupFee,
    options,
    zoneSurcharges,
  });
}
