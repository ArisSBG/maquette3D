import { describe, expect, it } from "vitest";
import { buildCsp, originOf } from "@/lib/csp";

describe("buildCsp", () => {
  const csp = buildCsp({ nonce: "abc", isDev: false, storageOrigins: ["http://localhost:9000", ""] });

  it("autorise WebAssembly et les workers blob pour three.js", () => {
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain("worker-src 'self' blob:");
  });
  it("utilise le nonce et interdit eval en production", () => {
    expect(csp).toContain("'nonce-abc'");
    expect(csp).not.toContain("'unsafe-eval'");
  });
  it("autorise l'origine S3 pour les images et les requêtes", () => {
    expect(csp).toMatch(/img-src [^;]*http:\/\/localhost:9000/);
    expect(csp).toMatch(/connect-src [^;]*http:\/\/localhost:9000/);
  });
  it("interdit l'intégration en iframe et les objets", () => {
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });
  it("ajoute unsafe-eval en développement (HMR)", () => {
    expect(buildCsp({ nonce: "n", isDev: true, storageOrigins: [] })).toContain("'unsafe-eval'");
  });
});

describe("originOf", () => {
  it("extrait l'origine ou renvoie une chaîne vide", () => {
    expect(originOf("http://localhost:9000/chart-public")).toBe("http://localhost:9000");
    expect(originOf("pas une url")).toBe("");
    expect(originOf(undefined)).toBe("");
  });
});
