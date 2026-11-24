import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import sharp, { type OutputInfo } from "sharp";
import { writeAudit } from "@/server/audit";
import { AuthorizationError, requireAction } from "@/server/auth-guard";
import { db } from "@/server/db";
import { deleteObject, putObject } from "@/server/storage";

export const runtime = "nodejs";

const MAX_BYTES = 10 * 1024 * 1024;

function isImage(b: Uint8Array): boolean {
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const webp = b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP";
  return png || jpeg || webp;
}

async function guard() {
  try {
    return { userId: (await requireAction("product.write")).id };
  } catch (e) {
    if (e instanceof AuthorizationError) return { response: NextResponse.json({ error: "Action non autorisée." }, { status: 403 }) };
    throw e;
  }
}

/** Supprime l'ancienne photo (objet + ligne) une fois la nouvelle en place. */
async function dropAsset(assetId: string | null) {
  if (!assetId) return;
  const old = await db.asset.findUnique({ where: { id: assetId }, select: { key: true, bucket: true } });
  if (!old) return;
  await db.asset.delete({ where: { id: assetId } });
  await deleteObject(old.bucket, old.key).catch(() => undefined);
}

/**
 * Photo du produit affichée dans le catalogue et en aperçu de partage.
 * Vrai type vérifié, image ré-encodée en WebP 1200 px (métadonnées supprimées), bucket public.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard();
  if (g.response) return g.response;
  const { id } = await params;
  const product = await db.product.findUnique({ where: { id }, select: { id: true, slug: true, thumbnailAssetId: true } });
  if (!product) return NextResponse.json({ error: "Produit introuvable." }, { status: 404 });

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 64 * 1024) {
    return NextResponse.json({ error: "Image trop lourde : 10 Mo maximum." }, { status: 413 });
  }
  let file: File | null = null;
  try {
    const entry = (await request.formData()).get("file");
    file = entry instanceof File ? entry : null;
  } catch {
    return NextResponse.json({ error: "Envoi invalide." }, { status: 400 });
  }
  if (!file || file.size === 0) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Image trop lourde : 10 Mo maximum." }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isImage(bytes)) return NextResponse.json({ error: "Format non accepté : PNG, JPG ou WebP." }, { status: 415 });

  let out: { data: Buffer; info: OutputInfo };
  try {
    out = await sharp(bytes, { limitInputPixels: 100_000_000, failOn: "error" })
      .rotate()
      .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    return NextResponse.json({ error: "Image illisible ou corrompue." }, { status: 422 });
  }

  const key = `products/${product.id}/image-${randomUUID()}.webp`;
  await putObject({ bucket: "PUBLIC", key, body: out.data, contentType: "image/webp" });
  const asset = await db.asset.create({
    data: { kind: "PRODUCT_IMAGE", bucket: "PUBLIC", key, mime: "image/webp", bytes: out.data.length, width: out.info.width, height: out.info.height },
  });
  await db.product.update({ where: { id: product.id }, data: { thumbnailAssetId: asset.id } });
  await dropAsset(product.thumbnailAssetId);
  await writeAudit({ userId: g.userId!, action: "product.image", entity: "Product", entityId: product.id, diff: { assetId: asset.id } });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard();
  if (g.response) return g.response;
  const { id } = await params;
  const product = await db.product.findUnique({ where: { id }, select: { id: true, thumbnailAssetId: true } });
  if (!product) return NextResponse.json({ error: "Produit introuvable." }, { status: 404 });
  await db.product.update({ where: { id }, data: { thumbnailAssetId: null } });
  await dropAsset(product.thumbnailAssetId);
  await writeAudit({ userId: g.userId!, action: "product.image.delete", entity: "Product", entityId: id });
  return NextResponse.json({ ok: true });
}
