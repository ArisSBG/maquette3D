import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import sharp from "sharp";
import type { ViewAngle } from "@/generated/prisma/enums";
import { db } from "@/server/db";
import { currentGuestHash, requestIp, sameHash } from "@/server/guest";
import { consumeRateLimit } from "@/server/ratelimit";
import { publicUrl, putObject } from "@/server/storage";
import { applyWatermark, loadWatermarkSettings } from "@/server/watermark";

export const runtime = "nodejs";
export const maxDuration = 60;

const ANGLES: ViewAngle[] = ["FRONT", "RIGHT", "BACK", "LEFT"];
const MAX_VIEW_BYTES = 6 * 1024 * 1024;

/**
 * Export des 4 vues. Le navigateur envoie les vues SANS filigrane (rendues par WebGL) ;
 * le serveur les range dans le bucket privé (réservées à l'équipe CHART), produit les versions
 * filigranées (bucket public, clé imprévisible) et ne renvoie que celles-ci au client.
 */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const limit = await consumeRateLimit("export", await requestIp());
  if (!limit.ok) return NextResponse.json({ error: "Trop d'exports en peu de temps. Réessayez plus tard." }, { status: 429 });

  const { token } = await params;
  const mockup = await db.mockup.findUnique({ where: { publicToken: token }, select: { id: true, reference: true, editTokenHash: true, status: true } });
  if (!mockup) return NextResponse.json({ error: "Maquette introuvable." }, { status: 404 });
  if (!sameHash(mockup.editTokenHash, await currentGuestHash())) {
    return NextResponse.json({ error: "Seul l'appareil qui a créé la maquette peut l'exporter." }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Envoi invalide." }, { status: 400 });
  }

  const settings = await loadWatermarkSettings();
  const out: Partial<Record<ViewAngle, string>> = {};

  for (const angle of ANGLES) {
    const entry = form.get(angle.toLowerCase());
    if (!(entry instanceof File) || entry.size === 0 || entry.size > MAX_VIEW_BYTES) {
      return NextResponse.json({ error: `Vue « ${angle} » manquante ou trop lourde.` }, { status: 400 });
    }
    const raw = new Uint8Array(await entry.arrayBuffer());
    let clean: Buffer;
    try {
      // Normalisation : on ne stocke qu'un PNG décodé et réencodé, de taille bornée.
      clean = await sharp(raw, { limitInputPixels: 9_000_000 }).resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    } catch {
      return NextResponse.json({ error: "Image de vue illisible." }, { status: 422 });
    }
    const marked = await applyWatermark(clean, settings);
    const stamp = createHash("sha256").update(clean).digest("hex").slice(0, 12);
    const cleanKey = `mockups/${mockup.id}/views/${angle.toLowerCase()}-${stamp}.png`;
    // Clé publique non devinable (jeton de partage + empreinte) : seul le lien partagé y mène.
    const markedKey = `previews/${token}/${angle.toLowerCase()}-${stamp}.png`;

    await Promise.all([
      putObject({ bucket: "PRIVATE", key: cleanKey, body: clean, contentType: "image/png" }),
      putObject({ bucket: "PUBLIC", key: markedKey, body: marked, contentType: "image/png" }),
    ]);

    for (const [watermarked, key, body] of [
      [false, cleanKey, clean],
      [true, markedKey, marked],
    ] as const) {
      const asset = await db.asset.upsert({
        where: { key },
        update: {},
        create: { kind: watermarked ? "VIEW_WATERMARKED" : "VIEW_CLEAN", bucket: watermarked ? "PUBLIC" : "PRIVATE", key, mime: "image/png", bytes: body.byteLength },
      });
      await db.mockupView.upsert({
        where: { mockupId_angle_watermarked: { mockupId: mockup.id, angle, watermarked } },
        update: { assetId: asset.id },
        create: { mockupId: mockup.id, angle, watermarked, assetId: asset.id },
      });
    }
    out[angle] = publicUrl(markedKey);
  }

  if (mockup.status === "DRAFT") await db.mockup.update({ where: { id: mockup.id }, data: { status: "EXPORTED" } });
  return NextResponse.json({ reference: mockup.reference, views: out });
}
