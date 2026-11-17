/**
 * Prix indicatif — fonction pure partagée : affichage instantané dans le navigateur,
 * recalcul faisant foi côté serveur (sauvegarde, devis).
 * Tous les montants sont en FCFA entiers.
 */
import { z } from "zod";

export const pricingTiersSchema = z
  .array(
    z.object({
      minQty: z.number().int().positive(),
      /** Remise en % sur le prix unitaire à partir de cette quantité */
      discountPct: z.number().min(0).max(90).default(0),
      /** Prix unitaire imposé à partir de cette quantité (remplace le calcul) */
      unitPrice: z.number().int().positive().optional(),
    }),
  )
  .default([]);
export type PricingTiers = z.infer<typeof pricingTiersSchema>;

export const pricingExtrasSchema = z
  .object({
    /** Frais fixes par commande (calage, préparation des fichiers) */
    setupFee: z.number().int().min(0).default(0),
  })
  .default({ setupFee: 0 });

export interface PricingInput {
  basePrice: number;
  minQuantity: number;
  quantity: number;
  tiers: PricingTiers;
  setupFee?: number;
  /** Options choisies : modificateur fixe et/ou multiplicateur par pièce */
  options: { priceModifier: number; priceMultiplier?: number | null }[];
  /** Suppléments des zones effectivement imprimées */
  zoneSurcharges: number[];
}

export interface PriceBreakdown {
  quantity: number;
  /** Quantité facturée (au moins la quantité minimale) */
  billedQuantity: number;
  unitPrice: number;
  discountPct: number;
  setupFee: number;
  total: number;
  belowMinimum: boolean;
}

export function computePrice(input: PricingInput): PriceBreakdown {
  const quantity = Math.max(1, Math.round(input.quantity));
  const billedQuantity = Math.max(quantity, input.minQuantity);

  let unit = input.basePrice;
  for (const o of input.options) unit += o.priceModifier;
  for (const o of input.options) if (o.priceMultiplier) unit *= o.priceMultiplier;
  for (const s of input.zoneSurcharges) unit += s;

  const tier = [...input.tiers].sort((a, b) => b.minQty - a.minQty).find((t) => billedQuantity >= t.minQty);
  let discountPct = 0;
  if (tier?.unitPrice) {
    unit = tier.unitPrice + input.zoneSurcharges.reduce((a, b) => a + b, 0);
  } else if (tier) {
    discountPct = tier.discountPct;
    unit = unit * (1 - discountPct / 100);
  }

  const unitPrice = Math.max(0, Math.round(unit));
  const setupFee = Math.max(0, Math.round(input.setupFee ?? 0));
  return {
    quantity,
    billedQuantity,
    unitPrice,
    discountPct,
    setupFee,
    total: unitPrice * billedQuantity + setupFee,
    belowMinimum: quantity < input.minQuantity,
  };
}
