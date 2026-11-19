import "server-only";
import sharp, { type OverlayOptions } from "sharp";
import { BRAND } from "@/lib/brand";
import { db } from "@/server/db";
import { getObject } from "@/server/storage";

/**
 * Filigrane appliqué CÔTÉ SERVEUR sur les vues remises au client.
 * Les vues propres ne quittent jamais le bucket privé ; seules les versions filigranées sont publiées.
 * Réglages : table WatermarkSetting (logo, opacité, mode mosaïque / centre / coin, taille).
 */
export async function loadWatermarkSettings() {
  const s = await db.watermarkSetting.findUnique({ where: { id: 1 } });
  let logo: Buffer | null = null;
  if (s?.logoAssetId) {
    const asset = await db.asset.findUnique({ where: { id: s.logoAssetId }, select: { key: true, bucket: true } });
    if (asset) logo = Buffer.from(await getObject(asset.bucket, asset.key));
  }
  return {
    active: s?.active ?? true,
    opacity: s?.opacity ?? 0.4,
    mode: (s?.mode ?? "tile") as "tile" | "center" | "corner",
    scale: s?.scale ?? 0.25,
    logo,
  };
}

type Settings = Awaited<ReturnType<typeof loadWatermarkSettings>>;

/** Motif texte (nom de l'application) en diagonale (utilisé tant qu'aucun logo n'est configuré). */
function textTile(size: number, opacity: number): Buffer {
  const fontSize = Math.round(size * 0.16);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  <g transform="rotate(-30 ${size / 2} ${size / 2})" fill="#1D1A39" fill-opacity="${opacity}" font-family="Poppins, Arial, sans-serif" font-weight="800" font-size="${fontSize}" letter-spacing="${fontSize * 0.15}" text-anchor="middle">
    <text x="${size / 2}" y="${size * 0.42}">${BRAND.watermarkText}</text>
    <text x="${size / 2}" y="${size * 0.42 + fontSize * 0.9}" font-size="${Math.round(fontSize * 0.42)}" font-weight="600" letter-spacing="2">APERÇU NON CONTRACTUEL</text>
  </g></svg>`;
  return Buffer.from(svg);
}

export async function applyWatermark(input: Uint8Array, settings: Settings): Promise<Buffer> {
  const base = sharp(input);
  const { width = 1600, height = 1600 } = await base.metadata();
  if (!settings.active) return base.png().toBuffer();

  const overlays: OverlayOptions[] = [];
  if (settings.logo) {
    const logoW = Math.round(width * Math.min(0.8, Math.max(0.08, settings.scale)));
    const logo = await sharp(settings.logo)
      .resize({ width: logoW, withoutEnlargement: false })
      .ensureAlpha()
      .composite([{ input: Buffer.from([255, 255, 255, Math.round(255 * settings.opacity)]), raw: { width: 1, height: 1, channels: 4 }, tile: true, blend: "dest-in" }])
      .png()
      .toBuffer();
    if (settings.mode === "tile") overlays.push({ input: logo, tile: true, blend: "over" });
    else if (settings.mode === "corner") overlays.push({ input: logo, gravity: "southeast" });
    else overlays.push({ input: logo, gravity: "center" });
  } else {
    const tile = Math.round(Math.max(width, height) / 3);
    // Le texte couvre toute l'image : plus discret qu'un logo isolé pour laisser lire le visuel du client.
    overlays.push({ input: await sharp(textTile(tile, settings.opacity * 0.55)).png().toBuffer(), tile: true, blend: "over" });
  }
  // Mention discrète en bas : la vue reste identifiable même recadrée.
  const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.round(height * 0.05)}"><rect width="100%" height="100%" fill="#1D1A39" fill-opacity="0.85"/><text x="50%" y="66%" text-anchor="middle" fill="#FFFFFF" font-family="Poppins, Arial, sans-serif" font-weight="700" font-size="${Math.round(height * 0.022)}">Aperçu ${BRAND.name} — non contractuel</text></svg>`;
  overlays.push({ input: Buffer.from(banner), gravity: "south" });

  return base.composite(overlays).png({ compressionLevel: 8 }).toBuffer();
}
