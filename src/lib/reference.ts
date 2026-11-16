import { randomBytes } from "node:crypto";

/** Alphabet sans caractères ambigus (0/O, 1/I/L) pour une référence dictée au téléphone. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Référence lisible : MQ-XXXXXXXX (même format que le site Laravel). */
export function generateMockupReference(): string {
  return `MQ-${randomString(8)}`;
}

export const MOCKUP_REFERENCE_RE = /^MQ-[A-Z0-9]{8}$/;

/** Jeton aléatoire URL-safe (lien public /m/<token>, jeton d'édition). */
export function generateToken(bytes = 18): string {
  return randomBytes(bytes).toString("base64url");
}

function randomString(length: number): string {
  // Rejet des octets hors plage pour éviter le biais du modulo.
  const max = 256 - (256 % ALPHABET.length);
  let out = "";
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < max) out += ALPHABET[byte % ALPHABET.length];
      if (out.length === length) break;
    }
  }
  return out;
}
