import { describe, expect, it } from "vitest";
import { computeUvLayout, type UvMeshInput } from "@/lib/uv-layout/compute";

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/**
 * Panneau vertical face à +Z (x vers la droite, y vers le haut), déplié tel quel :
 * u = x, v = 1 - y (convention glTF : v = 0 en haut de l'image).
 */
function panel(offsetU = 0, z = 0.1, flipU = false): UvMeshInput {
  const pos = [0, 0, z, 1, 0, z, 1, 1, z, 0, 1, z];
  const uv = [0, 1, 1, 1, 1, 0, 0, 0].map((v, i) => (i % 2 === 0 ? (flipU ? 1 - v : v) * 0.4 + offsetU : v * 0.4));
  return { positions: new Float32Array(pos), uvs: new Float32Array(uv), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), matrix: IDENTITY };
}

/** Devant + dos : un volume, pour que l'extérieur des faces soit défini (comme un vêtement). */
function garment(flipU = false): UvMeshInput[] {
  const back = { ...panel(0.5, -0.1, flipU), indices: new Uint32Array([0, 2, 1, 0, 3, 2]) }; // tourné vers -Z
  return [panel(0, 0.1, flipU), back];
}

describe("computeUvLayout", () => {
  it("fusionne les triangles d'une pièce en un seul contour", () => {
    const layout = computeUvLayout([panel()])!;
    expect(layout.outline).toHaveLength(1);
    expect(layout.outline[0]).toHaveLength(1); // pas de trou
    expect(layout.outline[0]![0]!.length).toBe(8); // 4 sommets
    expect(layout.islands[0]).toEqual({ x: 0, y: 0, w: 0.4, h: 0.4 });
  });

  it("patron dans le bon sens : ni rotation ni miroir, devant en premier", () => {
    const layout = computeUvLayout(garment())!;
    expect(layout.islands[0]!.x).toBe(0); // le devant (u 0-0.4), pas le dos (u 0.5-0.9)
    expect(layout.upRotation).toBe(0);
    expect(layout.mirror).toBe(false);
  });

  it("détecte un patron déplié en miroir", () => {
    const layout = computeUvLayout(garment(true))!;
    expect(layout.mirror).toBe(true);
    expect(layout.upRotation).toBe(0);
  });

  it("deux parois superposées (intérieur + extérieur) donnent une seule pièce pleine", () => {
    const outer = panel(0, 0.1);
    const inner = { ...panel(0, 0.09), indices: new Uint32Array([0, 2, 1, 0, 3, 2]) }; // faces retournées
    const layout = computeUvLayout([outer, inner])!;
    expect(layout.outline).toHaveLength(1);
    expect(layout.outline[0]).toHaveLength(1);
  });

  it("ignore un modèle sans UV exploitables", () => {
    const flat = { ...panel(), uvs: new Float32Array(8) };
    expect(computeUvLayout([flat])).toBeNull();
  });
});
