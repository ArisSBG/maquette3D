import "server-only";
import { cache } from "react";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { ConfiguratorProduct } from "@/features/configurator/types";
import { pricingExtrasSchema, pricingTiersSchema } from "@/lib/pricing/compute";
import { db } from "@/server/db";
import { publicUrl } from "@/server/storage";
import { getUvLayouts } from "@/server/uv-layout";

const materialSchema = z
  .object({
    roughness: z.number().min(0).max(1).optional(),
    metalness: z.number().min(0).max(1).optional(),
    sheen: z.number().min(0).max(1).optional(),
    clearcoat: z.number().min(0).max(1).optional(),
  })
  .nullable()
  .catch(null);

/** Produit avec tout ce qu'il faut pour le configurateur (une seule requête). */
async function loadProduct(where: Prisma.ProductWhereInput) {
  const product = await db.product.findFirst({
    where,
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      status: true,
      basePrice: true,
      minQuantity: true,
      category: { select: { name: true, slug: true } },
      modelAsset: { select: { id: true, key: true, bytes: true, triangles: true } },
      thumbnailAsset: { select: { key: true } },
      pricingRule: { select: { tiers: true, extras: true } },
      colors: { orderBy: [{ sortOrder: "asc" }], select: { id: true, name: true, hex: true, material: true, isDefault: true } },
      zones: {
        orderBy: [{ sortOrder: "asc" }],
        select: { id: true, slug: true, name: true, meshName: true, method: true, widthMm: true, heightMm: true, bleedMm: true, safeMarginMm: true, targetDpi: true, surcharge: true },
      },
      options: {
        orderBy: [{ sortOrder: "asc" }],
        select: {
          id: true,
          code: true,
          label: true,
          values: { orderBy: [{ sortOrder: "asc" }], select: { id: true, label: true, priceModifier: true, priceMultiplier: true, isDefault: true } },
        },
      },
    },
  });
  if (!product) return null;
  // Patrons UV prêts à dessiner (calculés une fois par modèle, puis lus en cache).
  const uvLayouts = product.modelAsset ? await getUvLayouts(product.modelAsset.id, product.zones) : {};

  return {
    ...product,
    uvLayouts,
    modelUrl: product.modelAsset ? publicUrl(product.modelAsset.key) : null,
    thumbnailUrl: product.thumbnailAsset ? publicUrl(product.thumbnailAsset.key) : null,
    colors: product.colors.map((c) => ({ ...c, material: materialSchema.parse(c.material ?? null) })),
    tiers: pricingTiersSchema.catch([]).parse(product.pricingRule?.tiers ?? []),
    setupFee: pricingExtrasSchema.catch({ setupFee: 0 }).parse(product.pricingRule?.extras ?? {}).setupFee,
  };
}

/** Produit publié (page publique), mémoïsé pendant le rendu (metadata + page). */
export const getPublishedProduct = cache((slug: string) => loadProduct({ slug, status: "PUBLISHED", category: { active: true } }));

/** N'importe quel produit, quel que soit son statut (back office : aperçu des brouillons). */
export const getProductForAdmin = cache((id: string) => loadProduct({ id }));

export type PublishedProduct = NonNullable<Awaited<ReturnType<typeof loadProduct>>>;

export function toConfiguratorProduct(product: PublishedProduct): ConfiguratorProduct {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    basePrice: product.basePrice,
    minQuantity: product.minQuantity,
    modelUrl: product.modelUrl,
    thumbnailUrl: product.thumbnailUrl,
    zones: product.zones.map((z) => ({
      slug: z.slug,
      name: z.name,
      meshName: z.meshName,
      method: z.method,
      widthMm: z.widthMm,
      heightMm: z.heightMm,
      bleedMm: z.bleedMm,
      safeMarginMm: z.safeMarginMm,
      targetDpi: z.targetDpi,
      surcharge: z.surcharge,
    })),
    uvLayouts: Object.fromEntries(product.zones.flatMap((z) => (product.uvLayouts[z.meshName] ? [[z.slug, product.uvLayouts[z.meshName]!]] : []))),
    colors: product.colors,
    options: product.options,
    tiers: product.tiers,
    setupFee: product.setupFee,
  };
}
