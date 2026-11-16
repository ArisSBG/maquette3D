import "server-only";
import { cache } from "react";
import { z } from "zod";
import { db } from "@/server/db";
import { publicUrl } from "@/server/storage";

const materialSchema = z
  .object({
    roughness: z.number().min(0).max(1).optional(),
    metalness: z.number().min(0).max(1).optional(),
    sheen: z.number().min(0).max(1).optional(),
    clearcoat: z.number().min(0).max(1).optional(),
  })
  .nullable()
  .catch(null);

/** Produit publié avec tout ce qu'il faut pour la page produit (une seule requête, mémoïsée par rendu). */
export const getPublishedProduct = cache(async (slug: string) => {
  const product = await db.product.findFirst({
    where: { slug, status: "PUBLISHED", category: { active: true } },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      basePrice: true,
      minQuantity: true,
      category: { select: { name: true, slug: true } },
      modelAsset: { select: { key: true, bytes: true, triangles: true } },
      thumbnailAsset: { select: { key: true } },
      colors: { orderBy: [{ sortOrder: "asc" }], select: { id: true, name: true, hex: true, material: true, isDefault: true } },
      zones: {
        orderBy: [{ sortOrder: "asc" }],
        select: { id: true, slug: true, name: true, method: true, widthMm: true, heightMm: true, surcharge: true },
      },
      options: {
        orderBy: [{ sortOrder: "asc" }],
        select: {
          id: true,
          code: true,
          label: true,
          values: { orderBy: [{ sortOrder: "asc" }], select: { id: true, label: true, priceModifier: true, isDefault: true } },
        },
      },
    },
  });
  if (!product) return null;

  return {
    ...product,
    modelUrl: product.modelAsset ? publicUrl(product.modelAsset.key) : null,
    thumbnailUrl: product.thumbnailAsset ? publicUrl(product.thumbnailAsset.key) : null,
    colors: product.colors.map((c) => ({ ...c, material: materialSchema.parse(c.material ?? null) })),
  };
});

export type PublishedProduct = NonNullable<Awaited<ReturnType<typeof getPublishedProduct>>>;
