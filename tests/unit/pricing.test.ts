import { describe, expect, it } from "vitest";
import { computePrice } from "@/lib/pricing/compute";

const base = { basePrice: 3500, minQuantity: 10, tiers: [{ minQty: 10, discountPct: 0 }, { minQty: 50, discountPct: 8 }, { minQty: 100, discountPct: 15 }], options: [], zoneSurcharges: [] };

describe("computePrice", () => {
  it("applique le palier de quantité", () => {
    expect(computePrice({ ...base, quantity: 10 }).unitPrice).toBe(3500);
    expect(computePrice({ ...base, quantity: 50 }).unitPrice).toBe(3220);
    expect(computePrice({ ...base, quantity: 100 }).total).toBe(2975 * 100);
  });

  it("facture au moins la quantité minimale", () => {
    const p = computePrice({ ...base, quantity: 3 });
    expect(p.belowMinimum).toBe(true);
    expect(p.billedQuantity).toBe(10);
    expect(p.total).toBe(35000);
  });

  it("ajoute options et suppléments de zone avant la remise", () => {
    const p = computePrice({ ...base, quantity: 50, options: [{ priceModifier: 500 }], zoneSurcharges: [1500] });
    expect(p.unitPrice).toBe(Math.round((3500 + 500 + 1500) * 0.92));
  });

  it("ajoute les frais fixes une seule fois", () => {
    expect(computePrice({ ...base, quantity: 10, setupFee: 5000 }).total).toBe(35000 + 5000);
  });

  it("renvoie des entiers (FCFA sans décimales)", () => {
    const p = computePrice({ ...base, basePrice: 75, minQuantity: 100, quantity: 333, tiers: [{ minQty: 100, discountPct: 7 }] });
    expect(Number.isInteger(p.unitPrice)).toBe(true);
    expect(Number.isInteger(p.total)).toBe(true);
  });
});
