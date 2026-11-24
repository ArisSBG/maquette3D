import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { mockupConfigSchema } from "@/lib/schemas/mockup-config";
import type { MockupStatus } from "@/lib/schemas/enums";
import { db } from "@/server/db";
import { signedDownloadUrl } from "@/server/storage";

export const MOCKUPS_PAGE_SIZE = 24;

export interface MockupListFilters {
  q?: string;
  status?: MockupStatus;
  page?: number;
}

/** Liste des maquettes clients pour le back office (aperçu = vue avant sans filigrane, URL signée courte). */
export async function listMockups({ q, status, page = 1 }: MockupListFilters) {
  const where: Prisma.MockupWhereInput = {
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { reference: { contains: q.trim().toUpperCase() } },
            { product: { name: { contains: q.trim(), mode: "insensitive" } } },
            { customerName: { contains: q.trim(), mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [total, rows, counts] = await Promise.all([
    db.mockup.count({ where }),
    db.mockup.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * MOCKUPS_PAGE_SIZE,
      take: MOCKUPS_PAGE_SIZE,
      select: {
        id: true,
        reference: true,
        status: true,
        quantity: true,
        indicativePrice: true,
        customerName: true,
        createdAt: true,
        updatedAt: true,
        isLegacy: true,
        product: { select: { name: true } },
        color: { select: { name: true, hex: true } },
        _count: { select: { uploads: true, quotes: true } },
        views: { where: { angle: "FRONT" }, select: { watermarked: true, asset: { select: { key: true, bucket: true } } } },
      },
    }),
    db.mockup.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const items = await Promise.all(
    rows.map(async (m) => {
      // Vue propre de préférence (équipe), sinon la vue filigranée.
      const view = m.views.find((v) => !v.watermarked) ?? m.views[0];
      const thumbnail = view ? (view.asset.bucket === "PRIVATE" ? await signedDownloadUrl(view.asset.key, { expiresIn: 600 }) : null) : null;
      return { ...m, thumbnail, views: undefined };
    }),
  );
  return {
    items,
    total,
    pages: Math.max(1, Math.ceil(total / MOCKUPS_PAGE_SIZE)),
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Partial<Record<MockupStatus, number>>,
  };
}

const ANGLE_ORDER = { FRONT: 0, RIGHT: 1, BACK: 2, LEFT: 3 } as const;

/** Tout ce que l'équipe doit récupérer d'une maquette : vues propres, logos originaux, configuration détaillée. */
export async function getMockupForAdmin(id: string) {
  const m = await db.mockup.findUnique({
    where: { id },
    select: {
      id: true,
      reference: true,
      publicToken: true,
      status: true,
      quantity: true,
      indicativePrice: true,
      customerName: true,
      customerEmail: true,
      isLegacy: true,
      config: true,
      createdAt: true,
      updatedAt: true,
      productId: true,
      product: { select: { id: true, name: true, slug: true, zones: { select: { slug: true, name: true, widthMm: true, heightMm: true } }, options: { select: { code: true, label: true, values: { select: { id: true, label: true } } } } } },
      color: { select: { name: true, hex: true } },
      views: { select: { angle: true, watermarked: true, asset: { select: { id: true, key: true, bytes: true } } } },
      uploads: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          originalName: true,
          originalAsset: { select: { id: true, key: true, mime: true, bytes: true } },
          previewAsset: { select: { key: true, width: true, height: true } },
        },
      },
      quotes: { select: { id: true, status: true, channel: true, createdAt: true } },
    },
  });
  if (!m) return null;

  const cleanViews = await Promise.all(
    m.views
      .filter((v) => !v.watermarked)
      .sort((a, b) => ANGLE_ORDER[a.angle] - ANGLE_ORDER[b.angle])
      .map(async (v) => ({ angle: v.angle, assetId: v.asset.id, bytes: v.asset.bytes, url: await signedDownloadUrl(v.asset.key, { expiresIn: 900 }) })),
  );
  const uploads = await Promise.all(
    m.uploads.map(async (u) => ({
      id: u.id,
      assetId: u.originalAsset.id,
      name: u.originalName,
      mime: u.originalAsset.mime,
      bytes: u.originalAsset.bytes,
      width: u.previewAsset?.width ?? null,
      height: u.previewAsset?.height ?? null,
      previewUrl: u.previewAsset ? await signedDownloadUrl(u.previewAsset.key, { expiresIn: 900 }) : null,
      /** URLs signées pour l'éditeur 3D (logos chargés dans l'aperçu interactif) */
      editorUrl: u.previewAsset ? await signedDownloadUrl(u.previewAsset.key, { expiresIn: 3600 }) : null,
    })),
  );

  const config = mockupConfigSchema.safeParse(m.config);
  const zoneName = (slug: string) => m.product.zones.find((z) => z.slug === slug)?.name ?? slug;
  const elements = config.success
    ? Object.entries(config.data.zones).flatMap(([slug, d]) =>
        d.layers.map((l) => ({
          zone: zoneName(slug),
          kind: l.kind,
          label: l.kind === "text" ? `« ${l.text} » · ${l.font}, ${l.sizeMm} mm, ${l.color}` : `${l.name} · ${Math.round(l.wMm)} × ${Math.round(l.hMm)} mm`,
          rotation: l.rotationDeg,
        })),
      )
    : [];
  const options = config.success
    ? m.product.options.flatMap((o) => {
        const v = o.values.find((x) => x.id === config.data.options[o.code]);
        return v ? [{ label: o.label, value: v.label }] : [];
      })
    : [];

  return { ...m, config: config.success ? config.data : null, cleanViews, uploads, elements, options };
}
