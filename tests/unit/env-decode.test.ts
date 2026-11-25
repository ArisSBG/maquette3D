import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { DataUtils } from "three";
import { describe, expect, it } from "vitest";
import { decodeEnvironment } from "@/components/three/env-decode";
import { STUDIO_ENV_SIZE } from "@/components/three/studio-lights";

/** Image RGBE minimale : un seul pixel coloré par face (tous niveaux confondus). */
function fakeImage(size: number, mantissas: [number, number, number], exponent: number) {
  const levels: number[] = [];
  for (let w = size; w >= 8; w >>= 1) levels.push(w);
  const height = levels.reduce((a, w) => a + w, 0) * 6;
  const width = size * 2;
  const rgba = new Uint8ClampedArray(width * height * 4);
  rgba.set([...mantissas, 255], 0);
  rgba.set([exponent, 0, 0, 255], size * 4);
  return { rgba, width, height };
}

describe("decodeEnvironment", () => {
  it("convertit en demi-flottants comme three.js", () => {
    const { rgba, width, height } = fakeImage(16, [200, 100, 50], 129); // facteur 2^1 / 256
    const faces = decodeEnvironment(rgba, width, height, 16);
    const px = faces[0]!.mipmaps[0]!.data;
    expect(px[0]).toBe(DataUtils.toHalfFloat((200 + 0.5) * (2 / 256)));
    expect(px[1]).toBe(DataUtils.toHalfFloat((100 + 0.5) * (2 / 256)));
    expect(px[2]).toBe(DataUtils.toHalfFloat((50 + 0.5) * (2 / 256)));
    expect(px[3]).toBe(0x3c00); // alpha 1
    expect(px[4]).toBe(0); // pixel noir (exposant 0)
  });

  it("refuse une image aux dimensions inattendues", () => {
    expect(() => decodeEnvironment(new Uint8ClampedArray(16), 2, 2, 16)).toThrow();
  });

  it("décode l'éclairage livré avec le site : 6 faces, niveaux 256 → 8, valeurs plausibles", async () => {
    const file = path.join(process.cwd(), "public", "env", "studio.png");
    const { data, info } = await sharp(readFileSync(file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const faces = decodeEnvironment(new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), info.width, info.height, STUDIO_ENV_SIZE);
    expect(faces).toHaveLength(6);
    expect(faces[0]!.mipmaps.map((m) => m.width)).toEqual([256, 128, 64, 32, 16, 8]);
    // Face du dessus (+Y : boîte à lumière d'intensité 3,2) nettement plus lumineuse que celle du dessous.
    const mean = (f: number) => {
      const d = faces[f]!.mipmaps.at(-1)!.data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += DataUtils.fromHalfFloat(d[i + 1]!);
      return s / (d.length / 4);
    };
    expect(mean(2)).toBeGreaterThan(mean(3));
    expect(mean(2)).toBeLessThan(10);
  });
});
