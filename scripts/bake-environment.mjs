// Pré-calcule l'éclairage studio (carte d'environnement préfiltrée PMREM de three.js) dans
// public/env/studio.png. Usage : pnpm env:bake (à relancer si l'éclairage ou three.js change).
//
// Pourquoi : générer cette carte dans le navigateur compile deux shaders très lourds
// (PMREMGGXConvolution, PMREMGGXIntegration) qui figeaient la page ~1,6 s au chargement.
// La carte ne dépend que de l'éclairage, identique pour tous : on la calcule une fois ici.
//
// Format : PNG RGB sans alpha (pas de prémultiplication), RGBE réparti sur deux moitiés :
// à gauche les mantisses R, G, B ; à droite l'exposant (canal R). Lignes : les 6 faces l'une sous
// l'autre, chacune avec ses niveaux de détail du plus grand au plus petit (alignés à gauche).
// Décodé par src/components/three/baked-environment.ts.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { STUDIO_BACKGROUND, STUDIO_LIGHTFORMERS, STUDIO_ENV_SIZE } from "../src/components/three/studio-lights.ts";

const root = path.resolve(import.meta.dirname, "..");
const threeBuild = path.join(root, "node_modules", "three", "build");

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || undefined });
const page = await browser.newPage();
await page.route("http://bake.local/**", (route) => {
  const url = new URL(route.request().url());
  if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" });
  const file = path.join(threeBuild, path.basename(url.pathname));
  return route.fulfill({ contentType: "text/javascript", body: readFileSync(file) });
});
await page.goto("http://bake.local/");

const result = await page.evaluate(
  async ({ background, formers, size }) => {
    const THREE = await import("http://bake.local/three.module.js");
    const renderer = new THREE.WebGLRenderer();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(background);
    for (const f of formers) {
      // Reproduction exacte de <Lightformer form="rect"> de drei : plan 1×1, basique, double face,
      // couleur × intensité, orienté vers l'origine.
      const mat = new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide });
      mat.color.set("white").multiplyScalar(f.intensity);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.position.set(...f.position);
      mesh.scale.set(...f.scale);
      mesh.lookAt(0, 0, 0);
      scene.add(mesh);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromScene(scene, 0, 0.1, 1000, { size });
    const gl = renderer.getContext();
    const levels = target.texture.mipmaps.map((m) => m.width);
    const faces = [];
    for (let face = 0; face < 6; face++) {
      const mips = [];
      for (let lod = 0; lod < levels.length; lod++) {
        const w = levels[lod];
        renderer.setRenderTarget(target, face, lod);
        const px = new Float32Array(w * w * 4);
        gl.readPixels(0, 0, w, w, gl.RGBA, gl.FLOAT, px);
        mips.push(Array.from(px));
      }
      faces.push(mips);
    }
    renderer.setRenderTarget(null);
    return { levels, faces };
  },
  { background: STUDIO_BACKGROUND, formers: STUDIO_LIGHTFORMERS, size: STUDIO_ENV_SIZE },
);
await browser.close();

// three.js retourne (flipEnvMap = -1) les textures cube qui ne sont pas des cibles de rendu :
// on enregistre donc le miroir en x de la carte (faces +X et -X échangées, chaque face retournée
// horizontalement), que ce retournement remet à l'endroit.
const { levels, faces } = result;
const size = levels[0];
const rowsPerFace = levels.reduce((a, w) => a + w, 0);
const width = size;
const height = rowsPerFace * 6;
const out = Buffer.alloc(width * 2 * height * 3);
const SWAP = [1, 0, 2, 3, 4, 5];
for (let dst = 0; dst < 6; dst++) {
  const src = faces[SWAP[dst]];
  let row = dst * rowsPerFace;
  for (let lod = 0; lod < levels.length; lod++) {
    const w = levels[lod];
    const px = src[lod];
    for (let y = 0; y < w; y++, row++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + (w - 1 - x)) * 4; // retournement horizontal
        const r = Math.max(0, px[i]);
        const g = Math.max(0, px[i + 1]);
        const b = Math.max(0, px[i + 2]);
        const m = Math.max(r, g, b);
        if (m < 1e-30) continue;
        const e = Math.ceil(Math.log2(m) + 1e-9);
        const scale = 256 / 2 ** e;
        const left = (row * width * 2 + x) * 3;
        const right = (row * width * 2 + width + x) * 3;
        out[left] = Math.min(255, Math.floor(r * scale));
        out[left + 1] = Math.min(255, Math.floor(g * scale));
        out[left + 2] = Math.min(255, Math.floor(b * scale));
        out[right] = Math.max(0, Math.min(255, e + 128));
      }
    }
  }
}
mkdirSync(path.join(root, "public", "env"), { recursive: true });
const file = path.join(root, "public", "env", "studio.png");
await sharp(out, { raw: { width: width * 2, height, channels: 3 } }).png({ compressionLevel: 9, palette: false }).toFile(file);
console.log(`Environnement pré-calculé : ${file} (faces ${size} px, ${levels.length} niveaux : ${levels.join("/")})`);
