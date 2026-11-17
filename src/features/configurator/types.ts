import type { MaterialSettings } from "@/components/three/product-model";
import type { PricingTiers } from "@/lib/pricing/compute";
import type { PrintZoneSpec } from "@/lib/schemas/mockup-config";

/** Données produit transmises par la page serveur au configurateur. */
export interface ConfiguratorProduct {
  id: string;
  slug: string;
  name: string;
  basePrice: number;
  minQuantity: number;
  modelUrl: string | null;
  thumbnailUrl: string | null;
  zones: PrintZoneSpec[];
  colors: { id: string; name: string; hex: string; material: MaterialSettings | null; isDefault: boolean }[];
  options: {
    id: string;
    code: string;
    label: string;
    values: { id: string; label: string; priceModifier: number; priceMultiplier: number | null; isDefault: boolean }[];
  }[];
  tiers: PricingTiers;
  setupFee: number;
}
