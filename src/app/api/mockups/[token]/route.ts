import { NextResponse } from "next/server";
import { z } from "zod";
import { currentGuestHash, requestIp } from "@/server/guest";
import { MockupError, updateMockup } from "@/server/mockups";
import { consumeRateLimit } from "@/server/ratelimit";

const bodySchema = z.object({ config: z.unknown() });

/** Met à jour une maquette existante (seulement depuis le navigateur qui l'a créée). */
export async function PATCH(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const limit = await consumeRateLimit("mockupSave", await requestIp());
  if (!limit.ok) return NextResponse.json({ error: "Trop d'enregistrements. Réessayez dans quelques minutes." }, { status: 429 });

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const owner = await currentGuestHash();
  if (!owner) return NextResponse.json({ error: "Cette maquette ne peut être modifiée que depuis l'appareil qui l'a créée." }, { status: 403 });

  try {
    const { token } = await params;
    return NextResponse.json(await updateMockup(token, body.data.config, owner));
  } catch (e) {
    if (e instanceof MockupError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
