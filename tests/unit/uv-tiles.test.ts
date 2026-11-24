import { Document } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";
import { normalizeUvTiles } from "@/lib/assets/optimize";

function docWithUvs(uvs: number[]) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const n = uvs.length / 2;
  const pos = doc.createAccessor().setType("VEC3").setArray(new Float32Array(n * 3)).setBuffer(buffer);
  const uv = doc.createAccessor().setType("VEC2").setArray(new Float32Array(uvs)).setBuffer(buffer);
  doc.createMesh("m").addPrimitive(doc.createPrimitive().setAttribute("POSITION", pos).setAttribute("TEXCOORD_0", uv));
  return { doc, uv };
}

describe("normalizeUvTiles", () => {
  it("ramène dans le carré 0-1 des UV décalées d'une tuile entière (cas Sketchfab : u entre 2 et 3)", () => {
    const { doc, uv } = docWithUvs([2.09, 0.057, 2.986, 0.961, 2.5, 0.5]);
    expect(normalizeUvTiles(doc)).toBe(1);
    const a = uv.getElement(0, []);
    expect(a[0]).toBeCloseTo(0.09, 5);
    expect(a[1]).toBeCloseTo(0.057, 5);
  });

  it("ne touche pas des UV déjà dans le carré", () => {
    const { doc, uv } = docWithUvs([0.1, 0.2, 0.9, 0.8]);
    expect(normalizeUvTiles(doc)).toBe(0);
    expect(uv.getElement(1, [])[0]).toBeCloseTo(0.9, 5);
  });

  it("ne décale pas des UV qui chevauchent deux tuiles (on ne peut pas les recentrer sans les casser)", () => {
    const { doc } = docWithUvs([0.5, 0.5, 1.5, 0.5]);
    expect(normalizeUvTiles(doc)).toBe(0);
  });
});
