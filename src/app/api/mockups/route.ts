import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureGuestHash, requestIp } from "@/server/guest";
import { createMockup, MockupError } from "@/server/mockups";
import { consumeRateLimit } from "@/server/ratelimit";

const bodySchema = z.object({ productId: z.string().min(1).max(40), config: z.unknown(), sourceToken: z.string().max(64).optional() });

/** Enregistre une nouvelle maquette (client invité). */
export async function POST(request: Request) {
  const limit = await consumeRateLimit("mockupSave", await requestIp());
  if (!limit.ok) return NextResponse.json({ error: "Trop d'enregistrements. Réessayez dans quelques minutes." }, { status: 429 });

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  try {
    const owner = await ensureGuestHash();
    const result = await createMockup(body.data.productId, body.data.config, owner, body.data.sourceToken);
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    if (e instanceof MockupError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
