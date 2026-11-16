import { describe, expect, it } from "vitest";
import { MOCKUP_REFERENCE_RE, generateMockupReference, generateToken } from "@/lib/reference";

describe("références de maquette", () => {
  it("respecte le format MQ-XXXXXXXX sans caractères ambigus", () => {
    for (let i = 0; i < 500; i++) {
      const ref = generateMockupReference();
      expect(ref).toMatch(MOCKUP_REFERENCE_RE);
      expect(ref.slice(3)).not.toMatch(/[01OIL]/);
    }
  });
  it("produit des valeurs distinctes", () => {
    const refs = new Set(Array.from({ length: 2000 }, generateMockupReference));
    expect(refs.size).toBe(2000);
  });
  it("génère des jetons URL-safe", () => {
    expect(generateToken()).toMatch(/^[A-Za-z0-9_-]{24}$/);
  });
});
