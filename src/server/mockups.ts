import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { priceForConfig } from "@/lib/pricing/for-config";
import { generateMockupReference, generateToken } from "@/lib/reference";
import { mockupConfigSchema, type MockupConfig } from "@/lib/schemas/mockup-config";
import { db } from "@/server/db";
import { sameHash } from "@/server/guest";
import { getProductForAdmin, type PublishedProduct } from "@/server/queries/products";
import { publicUrl, signedDownloadUrl } from "@/server/storage";

export class MockupError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/**
 * Valide une configuration envoyée par le navigateur contre le produit réel :
 * zones, couleur et options doivent exister, et chaque logo doit être un upload
 * de CE client (ou déjà rattaché à cette maquette). Renvoie la config nettoyée.
 */
async function validateConfig(product: PublishedProduct, raw: unknown, ownerHash: string, mockupId?: string): Promise<{ config: MockupConfig; uploadIds: string[] }> {
  const parsed = mockupConfigSchema.safeParse(raw);
  if (!parsed.success) throw new MockupError("Maquette invalide.");
  const config = parsed.data;

  const zoneSlugs = new Set(product.zones.map((z) => z.slug));
  for (const slug of Object.keys(config.zones)) if (!zoneSlugs.has(slug)) throw new MockupError("Zone d'impression inconnue.");
  if (config.colorId && !product.colors.some((c) => c.id === config.colorId)) throw new MockupError("Couleur inconnue.");
  for (const [code, valueId] of Object.entries(config.options)) {
    const option = product.options.find((o) => o.code === code);
    if (!option?.values.some((v) => v.id === valueId)) throw new MockupError("Option inconnue.");
  }

  const uploadIds = [...new Set(Object.values(config.zones).flatMap((d) => d.layers.flatMap((l) => (l.kind === "image" ? [l.uploadId ?? ""] : []))))];
  if (uploadIds.includes("")) throw new MockupError("Un logo n'a pas encore été envoyé. Réessayez.");
  if (uploadIds.length > 0) {
    const uploads = await db.mockupUpload.findMany({ where: { id: { in: uploadIds } }, select: { id: true, ownerKeyHash: true, mockupId: true } });
    const ok = uploads.length === uploadIds.length && uploads.every((u) => sameHash(u.ownerKeyHash, ownerHash) || (mockupId && u.mockupId === mockupId));
    if (!ok) throw new MockupError("Un des logos n'appartient pas à cette maquette.", 403);
  }
  return { config, uploadIds };
}

const hashToken = (t: string) => createHash("sha256").update(`mockup-edit:${t}`).digest("hex");

export interface SaveResult {
  reference: string;
  token: string;
  indicativePrice: number;
}

/** Crée une maquette (invité). Le prix est recalculé ici : c'est cette valeur qui fait foi. */
export async function createMockup(productId: string, raw: unknown, ownerHash: string, sourceToken?: string): Promise<SaveResult> {
  const product = await getProductForAdmin(productId);
  if (!product || product.status !== "PUBLISHED") throw new MockupError("Produit introuvable.", 404);
  // Copie d'une maquette partagée : ses logos peuvent être réutilisés.
  const source = sourceToken ? await db.mockup.findUnique({ where: { publicToken: sourceToken }, select: { id: true } }) : null;
  const { config, uploadIds } = await validateConfig(product, raw, ownerHash, source?.id);
  const price = priceForConfig(product, config);

  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = generateMockupReference();
    const token = generateToken();
    try {
      const mockup = await db.mockup.create({
        data: {
          reference,
          publicToken: token,
          editTokenHash: ownerHash,
          productId: product.id,
          colorId: config.colorId,
          config: config as unknown as Prisma.InputJsonValue,
          quantity: config.quantity,
          indicativePrice: price.total,
          status: "DRAFT",
        },
        select: { id: true },
      });
      // On ne rattache que les logos encore libres (ceux d'une maquette copiée restent à l'original).
      if (uploadIds.length) await db.mockupUpload.updateMany({ where: { id: { in: uploadIds }, mockupId: null }, data: { mockupId: mockup.id } });
      return { reference, token, indicativePrice: price.total };
    } catch (e) {
      // Collision de référence (très improbable) : on retente avec une nouvelle.
      if ((e as { code?: string }).code === "P2002") continue;
      throw e;
    }
  }
  throw new MockupError("Impossible de créer la référence. Réessayez.", 500);
}

/** Met à jour une maquette : réservé au navigateur qui l'a créée. Une maquette livrée n'est plus modifiable. */
export async function updateMockup(token: string, raw: unknown, ownerHash: string): Promise<SaveResult> {
  const mockup = await db.mockup.findUnique({ where: { publicToken: token }, select: { id: true, productId: true, editTokenHash: true, status: true, reference: true } });
  if (!mockup) throw new MockupError("Maquette introuvable.", 404);
  if (!sameHash(mockup.editTokenHash, ownerHash)) throw new MockupError("Cette maquette ne peut être modifiée que depuis l'appareil qui l'a créée.", 403);
  if (mockup.status === "DELIVERED") throw new MockupError("Cette maquette a déjà été livrée : créez-en une nouvelle.", 409);
  const product = await getProductForAdmin(mockup.productId);
  if (!product) throw new MockupError("Produit introuvable.", 404);
  const { config, uploadIds } = await validateConfig(product, raw, ownerHash, mockup.id);
  const price = priceForConfig(product, config);

  await db.$transaction([
    db.mockup.update({
      where: { id: mockup.id },
      data: { config: config as unknown as Prisma.InputJsonValue, colorId: config.colorId, quantity: config.quantity, indicativePrice: price.total },
    }),
    db.mockupUpload.updateMany({ where: { id: { in: uploadIds } }, data: { mockupId: mockup.id } }),
  ]);
  return { reference: mockup.reference, token, indicativePrice: price.total };
}

export { hashToken };

/** Maquette à afficher sur /m/<token> : produit, config, URLs des logos et des vues filigranées. */
export async function loadSharedMockup(token: string, viewerHash: string | null) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const mockup = await db.mockup.findUnique({
    where: { publicToken: token },
    select: {
      id: true,
      reference: true,
      productId: true,
      config: true,
      status: true,
      isLegacy: true,
      editTokenHash: true,
      indicativePrice: true,
      createdAt: true,
      uploads: { select: { id: true, previewAsset: { select: { key: true, width: true, height: true } } } },
      views: { where: { watermarked: true }, select: { angle: true, asset: { select: { key: true } } } },
    },
  });
  if (!mockup) return null;
  const product = await getProductForAdmin(mockup.productId);
  if (!product) return null;

  const config = mockupConfigSchema.safeParse(mockup.config);
  const uploads: Record<string, string> = {};
  await Promise.all(
    mockup.uploads.map(async (u) => {
      if (u.previewAsset) uploads[u.id] = await signedDownloadUrl(u.previewAsset.key, { expiresIn: 3600 });
    }),
  );
  return {
    reference: mockup.reference,
    token,
    status: mockup.status,
    isLegacy: mockup.isLegacy,
    canEdit: sameHash(mockup.editTokenHash, viewerHash) && mockup.status !== "DELIVERED",
    config: config.success ? config.data : null,
    uploads,
    views: Object.fromEntries(mockup.views.map((v) => [v.angle, publicUrl(v.asset.key)])) as Partial<Record<"FRONT" | "RIGHT" | "BACK" | "LEFT", string>>,
    indicativePrice: mockup.indicativePrice,
    product,
  };
}
