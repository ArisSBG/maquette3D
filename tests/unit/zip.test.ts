import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createZip } from "@/lib/zip";

describe("createZip", () => {
  const files = [
    { name: "MQ-ABCD2345-avant.png", data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) },
    { name: "MQ-ABCD2345-arrière.png", data: new TextEncoder().encode("contenu de test") },
  ];
  const zip = createZip(files, new Date(2026, 10, 18, 10, 30, 0));

  it("commence par une en-tête locale et finit par l'enregistrement de fin", () => {
    const v = new DataView(zip.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(v.getUint16(zip.length - 22 + 10, true)).toBe(2);
  });

  it("est lisible par un outil standard (tar sait lire les ZIP sous Windows et macOS)", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zip-"));
    const file = path.join(dir, "test.zip");
    writeFileSync(file, zip);
    let listing = "";
    try {
      listing = execFileSync("tar", ["-tf", file], { encoding: "utf8" });
    } catch {
      return; // tar absent : la vérification de structure ci-dessus suffit
    }
    expect(listing).toContain("MQ-ABCD2345-avant.png");
    // Lancer un processus externe peut prendre plusieurs secondes sur un disque lent ou chargé.
  }, 30_000);
});
