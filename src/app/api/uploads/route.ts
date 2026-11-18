import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { db } from "@/server/db";
import { ensureGuestHash, requestIp } from "@/server/guest";
import { consumeRateLimit } from "@/server/ratelimit";
import { putObject, signedDownloadUrl } from "@/server/storage";

export const runtime = "nodejs";

const MAX_BYTES = 15 * 1024 * 1024;
/** Côté maximal conservé (au-delà, aucun gain à l'impression et un coût mémoire énorme) */
const MAX_SIDE = 8000;

type Kind = "png" | "jpeg" | "webp";

/** Vrai type d'après les premiers octets : l'extension et le Content-Type envoyés ne sont pas fiables. */
function sniff(b: Uint8Array): Kind | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "webp";
  return null;
}

/**
 * Envoi d'un logo par un client invité.
 * - limite de débit par IP, taille et vrai type vérifiés ;
 * - l'image est décodée puis ré-encodée en PNG par sharp : métadonnées supprimées (EXIF, GPS),
 *   et un fichier qui n'est pas réellement une image est refusé ;
 * - tout est stocké dans le bucket PRIVÉ, lisible seulement via URL signée de courte durée ;
 * - l'upload est rattaché à l'empreinte du cookie invité : seul ce navigateur peut l'utiliser dans une maquette.
 * Les SVG sont rasterisés dans le navigateur (aucun SVG n'est accepté ici) ; les PDF arriveront avec le worker.
 */
export async function POST(request: Request) {
  const ip = await requestIp();
  const limit = await consumeRateLimit("upload", ip);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `Trop d'envois en peu de temps. Réessayez dans ${Math.ceil(limit.retryAfterSec / 60)} min.` },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 64 * 1024) {
    return NextResponse.json({ error: "Fichier trop lourd : 15 Mo maximum." }, { status: 413 });
  }

  let file: File | null = null;
  let originalName = "logo";
  try {
    const form = await request.formData();
    const entry = form.get("file");
    file = entry instanceof File ? entry : null;
    const name = form.get("name");
    if (typeof name === "string") originalName = name.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 120) || "logo";
  } catch {
    return NextResponse.json({ error: "Envoi invalide." }, { status: 400 });
  }
  if (!file || file.size === 0) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Fichier trop lourd : 15 Mo maximum." }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return NextResponse.json({ error: "Format non accepté. Envoyez un PNG, un JPG ou un SVG." }, { status: 415 });

  let png: Buffer;
  let width: number;
  let height: number;
  try {
    const image = sharp(bytes, { limitInputPixels: 100_000_000, failOn: "error" }).rotate();
    const meta = await image.metadata();
    const out = await image
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 8 })
      .toBuffer({ resolveWithObject: true });
    png = out.data;
    width = out.info.width;
    height = out.info.height;
    if (!meta.width || !meta.height) throw new Error("dimensions");
  } catch {
    return NextResponse.json({ error: "Cette image est illisible ou corrompue." }, { status: 422 });
  }

  const ownerKeyHash = await ensureGuestHash();
  const id = randomUUID();
  const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
  const originalKey = `uploads/${id}/original.${kind === "jpeg" ? "jpg" : kind}`;
  const previewKey = `uploads/${id}/logo.png`;

  await Promise.all([
    putObject({ bucket: "PRIVATE", key: originalKey, body: bytes, contentType: `image/${kind}` }),
    putObject({ bucket: "PRIVATE", key: previewKey, body: png, contentType: "image/png" }),
  ]);

  const upload = await db.mockupUpload.create({
    data: {
      originalName,
      ownerKeyHash,
      status: "DONE",
      originalAsset: {
        create: { kind: "CUSTOMER_UPLOAD", bucket: "PRIVATE", key: originalKey, mime: `image/${kind}`, bytes: bytes.byteLength, sha256: sha(bytes) },
      },
      previewAsset: {
        create: { kind: "CUSTOMER_UPLOAD_PREVIEW", bucket: "PRIVATE", key: previewKey, mime: "image/png", bytes: png.byteLength, width, height, sha256: sha(png) },
      },
    },
    select: { id: true },
  });

  return NextResponse.json({ uploadId: upload.id, width, height, url: await signedDownloadUrl(previewKey, { expiresIn: 3600 }) });
}
