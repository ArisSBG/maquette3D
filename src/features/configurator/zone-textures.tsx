"use client";

/**
 * Applique le design de chaque zone UV sur ses meshes : une CanvasTexture par zone, redessinée
 * par le compositeur partagé quand la configuration change.
 * - « overlay » : patch `print_zone_*` posé au-dessus du support, texture transparente ;
 * - « paint »   : la surface du produit elle-même (patron complet d'un vêtement) ; la texture
 *                 remplace son matériau et la couleur du support est peinte en fond.
 * Calcule aussi le patron UV (pièces, contours) affiché dans le gabarit 2D, et gère la
 * manipulation directe sur le modèle : clic = choisir la zone, glisser = déplacer l'élément.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { PRINT_ZONE_PREFIX } from "@/lib/assets/budgets";
import { renderZone, zoneTextureSize } from "@/lib/compositor/render-zone";
import type { PrintZoneSpec } from "@/lib/schemas/mockup-config";
import { useConfigurator, useConfiguratorStore, useGesture } from "./context";
import { imageRegistry, type UvLayout } from "./store";

interface ZoneSurface {
  zone: PrintZoneSpec;
  meshes: THREE.Mesh[];
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  material: THREE.MeshStandardMaterial;
  originals: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  pxPerMm: number;
  mode: "overlay" | "paint";
  layout: UvLayout;
}

/** Noms de meshes d'une zone : un nom, ou plusieurs séparés par des virgules. */
export function zoneMeshNames(zone: Pick<PrintZoneSpec, "meshName">): string[] {
  return zone.meshName
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);
}

/**
 * Patron UV en mm (repère de la zone : origine en haut à gauche, y vers le bas) :
 * triangles pour remplir les pièces, bords libres pour les contours, pièces pour placer les éléments.
 */
function extractLayout(meshes: THREE.Mesh[], widthMm: number, heightMm: number): UvLayout {
  const tris: number[] = [];
  const edgeMap = new Map<string, [number, number, number, number] | null>();
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  const union = (x: string, y: string) => parent.set(find(x), find(y));
  const triKeys: string[] = [];
  /** Positions monde des 3 sommets de chaque triangle : servent à trouver l'orientation du patron */
  const world: number[] = [];
  const v3 = new THREE.Vector3();
  const box3 = new THREE.Box3();
  for (const m of meshes) box3.expandByObject(m);
  const center = box3.getCenter(new THREE.Vector3());

  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const uv = geo.getAttribute("uv");
    const pos = geo.getAttribute("position");
    if (!uv || !pos) continue;
    mesh.updateWorldMatrix(true, false);
    const index = geo.getIndex();
    const count = index ? index.count : uv.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const ids = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
      // Convention glTF : v = 0 en haut de l'image, comme y dans le gabarit.
      const pts = ids.map((id) => [uv.getX(id) * widthMm, uv.getY(id) * heightMm] as [number, number]);
      const [a, b, c] = pts as [[number, number], [number, number], [number, number]];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
      if (area < 1e-6) continue;
      const keys = pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`);
      for (const k of keys) if (!parent.has(k)) parent.set(k, k);
      union(keys[0]!, keys[1]!);
      union(keys[0]!, keys[2]!);
      tris.push(a[0], a[1], b[0], b[1], c[0], c[1]);
      triKeys.push(keys[0]!);
      for (const id of ids) {
        v3.fromBufferAttribute(pos, id).applyMatrix4(mesh.matrixWorld);
        world.push(v3.x, v3.y, v3.z);
      }
      for (let e = 0; e < 3; e++) {
        const k1 = keys[e]!;
        const k2 = keys[(e + 1) % 3]!;
        const key = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
        const p = pts[e]!;
        const q = pts[(e + 1) % 3]!;
        // Un bord partagé par deux triangles est intérieur ; vu une seule fois, c'est un contour de pièce.
        edgeMap.set(key, edgeMap.has(key) ? null : [p[0], p[1], q[0], q[1]]);
      }
    }
  }

  const edges: number[] = [];
  for (const seg of edgeMap.values()) if (seg) edges.push(...seg);

  const boxes = new Map<string, { minX: number; minY: number; maxX: number; maxY: number }>();
  for (let t = 0; t < triKeys.length; t++) {
    const root = find(triKeys[t]!);
    const box = boxes.get(root) ?? { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (let k = 0; k < 3; k++) {
      const x = tris[t * 6 + k * 2]!;
      const y = tris[t * 6 + k * 2 + 1]!;
      box.minX = Math.min(box.minX, x);
      box.minY = Math.min(box.minY, y);
      box.maxX = Math.max(box.maxX, x);
      box.maxY = Math.max(box.maxY, y);
    }
    boxes.set(root, box);
  }
  // Pièce principale : parmi les grandes pièces, celle tournée vers l'avant (+Z, vers la caméra de face) :
  // le devant d'un t-shirt plutôt que son dos, même si le dos est un peu plus grand.
  const facing = new Map<string, { front: number; area: number }>();
  const q0 = new THREE.Vector3();
  const q1 = new THREE.Vector3();
  const q2 = new THREE.Vector3();
  const fn = new THREE.Vector3();
  const fe = new THREE.Vector3();
  for (let t = 0; t < triKeys.length; t++) {
    q0.fromArray(world, t * 9);
    q1.fromArray(world, t * 9 + 3);
    q2.fromArray(world, t * 9 + 6);
    fn.crossVectors(fe.subVectors(q1, q0), q2.clone().sub(q0));
    const area = fn.length();
    if (area < 1e-12) continue;
    fn.divideScalar(area);
    const centroid = fe.copy(q0).add(q1).add(q2).divideScalar(3).sub(center);
    if (fn.dot(centroid) <= 0) continue; // face intérieure
    const root = find(triKeys[t]!);
    const acc = facing.get(root) ?? { front: 0, area: 0 };
    acc.front += fn.z * area;
    acc.area += area;
    facing.set(root, acc);
  }
  const byArea = [...boxes.entries()]
    .map(([root, b]) => ({ root, x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY }))
    .sort((p, q) => q.w * q.h - p.w * p.h);
  const largest = byArea[0] ? byArea[0].w * byArea[0].h : 0;
  const frontness = (r: string) => {
    const a = facing.get(r);
    return a && a.area > 0 ? a.front / a.area : -1;
  };
  const primary = byArea.filter((i) => i.w * i.h >= largest * 0.6).sort((p, q) => frontness(q.root) - frontness(p.root))[0];
  const ranked = primary ? [primary, ...byArea.filter((i) => i !== primary)] : byArea;
  const islands = ranked.map(({ x, y, w, h }) => ({ x, y, w, h }));

  const { upRotation, mirror } = detectOrientation(tris, world, triKeys, find, ranked[0]?.root, center);
  return { triangles: new Float32Array(tris), edges: new Float32Array(edges), islands, upRotation, mirror };
}

/**
 * Orientation du patron par rapport au produit, mesurée sur la plus grande pièce (devant d'un t-shirt…) :
 * dans quelle direction du patron le produit « monte » (Y monde) et vers où va sa « droite » vue de
 * l'extérieur. On en déduit la rotation (0/90/180/270°) et l'éventuel miroir qui remettent le patron
 * à l'endroit à l'écran. Seules les faces tournées vers l'extérieur comptent : sur un modèle à double
 * paroi, les faces intérieures partagent les mêmes UV et sont vues en miroir.
 */
function detectOrientation(
  tris: number[],
  world: number[],
  triKeys: string[],
  find: (k: string) => string,
  main: string | undefined,
  center: THREE.Vector3,
): { upRotation: UvLayout["upRotation"]; mirror: boolean } {
  const up = new THREE.Vector3(0, 1, 0);
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const n = new THREE.Vector3();
  const right = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  let hx = 0, hy = 0, rx = 0, ry = 0;

  for (let t = 0; t < triKeys.length; t++) {
    if (find(triKeys[t]!) !== main) continue;
    p0.fromArray(world, t * 9);
    p1.fromArray(world, t * 9 + 3);
    p2.fromArray(world, t * 9 + 6);
    n.crossVectors(e1.subVectors(p1, p0), e2.subVectors(p2, p0));
    if (n.lengthSq() < 1e-14) continue;
    n.normalize();
    const centroid = e1.copy(p0).add(p1).add(p2).divideScalar(3);
    if (n.dot(centroid.sub(center)) <= 0) continue; // face intérieure
    right.crossVectors(up, n);
    if (right.lengthSq() < 1e-6) continue; // face horizontale : pas de « droite »
    right.normalize();

    const [x0, y0, x1, y1, x2, y2] = [tris[t * 6]!, tris[t * 6 + 1]!, tris[t * 6 + 2]!, tris[t * 6 + 3]!, tris[t * 6 + 4]!, tris[t * 6 + 5]!];
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(det) < 1e-9) continue;
    // Gradient dans le plan du patron d'une grandeur f définie aux 3 sommets.
    const grad = (f0: number, f1: number, f2: number) => [((f1 - f0) * (y2 - y0) - (f2 - f0) * (y1 - y0)) / det, ((f2 - f0) * (x1 - x0) - (f1 - f0) * (x2 - x0)) / det];
    const [ghx, ghy] = grad(p0.y, p1.y, p2.y);
    const [grx, gry] = grad(p0.dot(right), p1.dot(right), p2.dot(right));
    const w = Math.abs(det);
    hx += ghx! * w;
    hy += ghy! * w;
    rx += grx! * w;
    ry += gry! * w;
  }

  const lh = Math.hypot(hx, hy) || 1;
  const lr = Math.hypot(rx, ry) || 1;
  let best = { score: -Infinity, upRotation: 0 as UvLayout["upRotation"], mirror: false };
  for (const mirror of [false, true]) {
    for (const rot of [0, 90, 180, 270] as const) {
      const a = (rot * Math.PI) / 180;
      // Écran = rotation · (miroir horizontal ?) · patron ; on veut « droite » → +x et « monte » → −y (écran).
      const toScreen = (x: number, y: number) => {
        const mx = mirror ? -x : x;
        return [mx * Math.cos(a) - y * Math.sin(a), mx * Math.sin(a) + y * Math.cos(a)];
      };
      const [rsx] = toScreen(rx / lr, ry / lr);
      const [, hsy] = toScreen(hx / lh, hy / lh);
      const score = rsx! - hsy!;
      if (score > best.score + 1e-6) best = { score, upRotation: rot, mirror };
    }
  }
  return { upRotation: best.upRotation, mirror: best.mirror };
}

export function ZoneTextures({ scene, maxTextureSize }: { scene: THREE.Object3D; maxTextureSize: number }) {
  const store = useConfiguratorStore();
  const zones = useConfigurator((s) => s.zones);
  const config = useConfigurator((s) => s.config);
  const imagesVersion = useConfigurator((s) => s.imagesVersion);
  const supportHex = useConfigurator((s) => s.supportHex);
  const { gl, invalidate } = useThree();

  const surfaces = useMemo(() => {
    const list: ZoneSurface[] = [];
    for (const zone of zones) {
      if (zone.method !== "UV") continue; // DECAL : géré par un composant dédié (à venir)
      const names = new Set(zoneMeshNames(zone));
      const meshes: THREE.Mesh[] = [];
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && names.has(m.name)) meshes.push(m);
      });
      if (meshes.length === 0) continue;
      const mode: ZoneSurface["mode"] = meshes.every((m) => m.name.startsWith(PRINT_ZONE_PREFIX)) ? "overlay" : "paint";

      const { width, height, pxPerMm } = zoneTextureSize(zone.widthMm, zone.heightMm, maxTextureSize);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace; // sinon les logos sortent délavés
      texture.flipY = false; // convention glTF : haut de l'image = v 0 (sinon les pièces apparaissent à l'envers)
      texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());

      let material: THREE.MeshStandardMaterial;
      if (mode === "overlay") {
        material = new THREE.MeshStandardMaterial({
          map: texture,
          transparent: true,
          roughness: 0.85,
          metalness: 0,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          depthWrite: false,
          side: THREE.FrontSide,
        });
      } else {
        // Même rendu que le matériau d'origine (rugosité, brillance…), avec la texture du patron.
        const first = meshes[0]!.material;
        const source = (Array.isArray(first) ? first[0] : first) as THREE.MeshStandardMaterial | undefined;
        material = source?.isMeshStandardMaterial ? (source.clone() as THREE.MeshStandardMaterial) : new THREE.MeshStandardMaterial({ roughness: 0.9 });
        material.map = texture;
        material.color.set("#ffffff");
        material.transparent = false;
      }
      list.push({ zone, meshes, canvas, texture, material, originals: new Map(), pxPerMm, mode, layout: extractLayout(meshes, zone.widthMm, zone.heightMm) });
    }
    // Inspection en développement (console : window.__zoneSurfaces)
    if (process.env.NODE_ENV !== "production") (window as unknown as { __zoneSurfaces?: unknown }).__zoneSurfaces = { list, scene };
    return list;
  }, [zones, scene, maxTextureSize, gl]);

  // Le gabarit 2D affiche le patron calculé ici.
  useEffect(() => {
    for (const s of surfaces) store.getState().setUvLayout(s.zone.slug, s.layout);
  }, [surfaces, store]);

  // Pose des matériaux de zone (dans l'effet : le nettoyage peut être rejoué par React en mode strict).
  // Au démontage : retour aux matériaux d'origine.
  useEffect(() => {
    for (const s of surfaces) {
      for (const mesh of s.meshes) {
        if (mesh.material !== s.material) s.originals.set(mesh, mesh.material);
        mesh.material = s.material;
        mesh.visible = true;
        if (s.mode === "overlay") mesh.renderOrder = 1;
      }
    }
    invalidate();
    return () => {
      for (const s of surfaces) for (const [mesh, original] of s.originals) mesh.material = original;
    };
  }, [surfaces, invalidate]);

  useEffect(() => {
    return () => {
      for (const s of surfaces) {
        s.texture.dispose();
        s.material.dispose();
      }
    };
  }, [surfaces]);

  // Redessin à chaque changement de configuration, d'image chargée ou de couleur du support.
  useEffect(() => {
    for (const s of surfaces) {
      const ctx = s.canvas.getContext("2d");
      if (!ctx) continue;
      const images = new Map<string, CanvasImageSource>();
      for (const layer of config.zones[s.zone.slug]?.layers ?? []) {
        const entry = imageRegistry.get(layer.id);
        if (entry) images.set(layer.id, entry.image);
      }
      if (s.mode === "paint") {
        ctx.fillStyle = supportHex;
        ctx.fillRect(0, 0, s.canvas.width, s.canvas.height);
      }
      renderZone({
        ctx,
        design: config.zones[s.zone.slug],
        widthMm: s.zone.widthMm,
        heightMm: s.zone.heightMm,
        pxPerMm: s.pxPerMm,
        images,
        clear: s.mode === "overlay",
        mirror: s.layout.mirror,
      });
      s.texture.needsUpdate = true;
    }
    invalidate(); // frameloop="demand"
  }, [surfaces, config.zones, imagesVersion, supportHex, invalidate]);

  return null;
}

/**
 * Glisser un élément directement sur le modèle (zones UV) : renvoie les gestionnaires
 * à poser sur le <primitive> du modèle.
 */
export function useDirectManipulation() {
  const store = useConfiguratorStore();
  const gesture = useGesture();
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  const dragging = useRef<{ id: string; zone: PrintZoneSpec; dx: number; dy: number } | null>(null);

  const zoneForMesh = (name: string) => store.getState().zones.find((z) => z.method === "UV" && zoneMeshNames(z).includes(name));
  const toMm = (zone: PrintZoneSpec, uv: THREE.Vector2) => ({ x: uv.x * zone.widthMm, y: uv.y * zone.heightMm });

  const end = useCallback(() => {
    const d = dragging.current;
    if (!d) return;
    dragging.current = null;
    if (controls) controls.enabled = true;
    gesture.end(d.id);
  }, [controls, gesture]);

  useEffect(() => {
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [end]);

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    const zone = zoneForMesh(e.object.name);
    if (!zone || !e.uv) return;
    const state = store.getState();
    const p = toMm(zone, e.uv);
    // Élément touché : le plus haut dont la boîte contient le point (approximation pour le texte).
    const layers = state.config.zones[zone.slug]?.layers ?? [];
    const hit = [...layers].reverse().find((l) => {
      const w = l.kind === "image" ? l.wMm : l.sizeMm * Math.max(2, l.text.length * 0.6);
      const h = l.kind === "image" ? l.hMm : l.sizeMm * 1.4;
      return Math.abs(p.x - l.xMm) <= w / 2 && Math.abs(p.y - l.yMm) <= h / 2;
    });
    // Pas d'élément sous le doigt : on laisse tourner le produit.
    if (!hit) return;
    e.stopPropagation();
    if (state.activeZone !== zone.slug) state.setActiveZone(zone.slug);
    state.select(hit.id);
    dragging.current = { id: hit.id, zone, dx: hit.xMm - p.x, dy: hit.yMm - p.y };
    if (controls) controls.enabled = false;
    gesture.begin(hit.id);
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const d = dragging.current;
    if (!d || !e.uv || !zoneMeshNames(d.zone).includes(e.object.name)) return;
    e.stopPropagation();
    const p = toMm(d.zone, e.uv);
    store.getState().updateLayer(d.id, { xMm: round(p.x + d.dx), yMm: round(p.y + d.dy) });
  };

  return { onPointerDown, onPointerMove };
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}
