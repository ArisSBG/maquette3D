"use client";

/**
 * Gabarit 2D façon studio : le patron du produit (pièces dépliées à plat) sur le plan de travail.
 * On y place logos et textes à l'échelle réelle ; le dessin passe par le même compositeur que la
 * texture 3D, donc ce qui est vu ici est exactement ce qui est plaqué sur le modèle.
 *
 * Le canvas couvre tout l'espace de travail et dessine avec une transformation (zoom + déplacement) :
 * l'image reste nette à tous les niveaux de zoom sans créer de canvas géant.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AlignHorizontalJustifyCenter, ArrowUpToLine, Copy, FlipHorizontal2, RefreshCw, RotateCw, Trash2 } from "lucide-react";
import { measureTextLayer, renderZone } from "@/lib/compositor/render-zone";
import type { Layer, PrintZoneSpec } from "@/lib/schemas/mockup-config";
import { cn } from "@/lib/utils";
import { useConfigurator, useConfiguratorStore, useGesture, useHistory } from "./context";
import { imageRegistry, type UvLayout } from "./store";

const MARGIN = 32; // espace autour du patron quand il est ajusté à l'écran (px)
const SNAP_PX = 6;
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 12;

type Box = { wMm: number; hMm: number };

let measureCtx: CanvasRenderingContext2D | null = null;
function layerBox(layer: Layer): Box {
  if (layer.kind === "image") return { wMm: layer.wMm, hMm: layer.hMm };
  measureCtx ??= document.createElement("canvas").getContext("2d");
  return measureCtx ? measureTextLayer(measureCtx, layer) : { wMm: layer.sizeMm * 4, hMm: layer.sizeMm * 1.2 };
}

/** Point (mm) dans le repère local de l'élément (rotation annulée). */
function toLocal(layer: Layer, x: number, y: number) {
  const a = (-layer.rotationDeg * Math.PI) / 180;
  const dx = x - layer.xMm;
  const dy = y - layer.yMm;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}

function hitTest(layers: Layer[], x: number, y: number, tolMm: number): Layer | undefined {
  return [...layers].reverse().find((l) => {
    const b = layerBox(l);
    const p = toLocal(l, x, y);
    return Math.abs(p.x) <= b.wMm / 2 + tolMm && Math.abs(p.y) <= b.hMm / 2 + tolMm;
  });
}

/** Pièce du patron qui contient un point (pour centrer et aimanter sur la pièce, pas sur toute la feuille). */
function islandAt(layout: UvLayout | undefined, x: number, y: number) {
  return layout?.islands.find((i) => x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h);
}

/** Chemin des pièces du patron en mm (mis en cache : jusqu'à 50 000 triangles). */
const pathCache = new WeakMap<UvLayout, { fill: Path2D; edges: Path2D }>();
function layoutPaths(layout: UvLayout) {
  let cached = pathCache.get(layout);
  if (!cached) {
    const fill = new Path2D();
    const t = layout.triangles;
    for (let i = 0; i < t.length; i += 6) {
      const [x0, y0, x1, y1, x2, y2] = [t[i]!, t[i + 1]!, t[i + 2]!, t[i + 3]!, t[i + 4]!, t[i + 5]!];
      // Tous les triangles dans le même sens : sinon, sur un modèle à double paroi, les faces intérieures
      // (sens inverse) annulent les faces extérieures au remplissage et la pièce apparaît trouée.
      const ccw = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0) > 0;
      fill.moveTo(x0, y0);
      if (ccw) {
        fill.lineTo(x1, y1);
        fill.lineTo(x2, y2);
      } else {
        fill.lineTo(x2, y2);
        fill.lineTo(x1, y1);
      }
      fill.closePath();
    }
    const edges = new Path2D();
    const e = layout.edges;
    for (let i = 0; i < e.length; i += 4) {
      edges.moveTo(e[i]!, e[i + 1]!);
      edges.lineTo(e[i + 2]!, e[i + 3]!);
    }
    cached = { fill, edges };
    pathCache.set(layout, cached);
  }
  return cached;
}

type Drag =
  | { mode: "move"; id: string; dx: number; dy: number }
  | { mode: "resize"; id: string; startDist: number; startW: number; startH: number; startSize: number }
  | { mode: "rotate"; id: string }
  | { mode: "pan"; startX: number; startY: number; panX: number; panY: number };

export function ZoneEditor2D({ className, onReplaceImage }: { className?: string; onReplaceImage?: (layerId: string) => void }) {
  const store = useConfiguratorStore();
  const zones = useConfigurator((s) => s.zones);
  const activeZone = useConfigurator((s) => s.activeZone);
  const design = useConfigurator((s) => s.config.zones[s.activeZone]);
  const selectedId = useConfigurator((s) => s.selectedId);
  const snap = useConfigurator((s) => s.snap);
  const imagesVersion = useConfigurator((s) => s.imagesVersion);
  const supportHex = useConfigurator((s) => s.supportHex);
  const layout = useConfigurator((s) => s.uvLayouts[s.activeZone]);
  const tool = useConfigurator((s) => s.tool);
  const view = useConfigurator((s) => s.view);
  const preview = useConfigurator((s) => s.preview);
  const gesture = useGesture();
  const history = useHistory();

  const zone = zones.find((z) => z.slug === activeZone);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [spaceDown, setSpaceDown] = useState(false);
  const drag = useRef<Drag | null>(null);
  const rotationRef = useRef(0);
  const mirrorRef = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Échelle « ajustée » : la feuille, ou seulement les pièces du patron, tient dans l'écran.
  const content = useMemo(() => {
    if (!zone) return null;
    if (layout && layout.islands.length > 0) {
      const minX = Math.min(...layout.islands.map((i) => i.x));
      const minY = Math.min(...layout.islands.map((i) => i.y));
      const maxX = Math.max(...layout.islands.map((i) => i.x + i.w));
      const maxY = Math.max(...layout.islands.map((i) => i.y + i.h));
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }
    return { x: 0, y: 0, w: zone.widthMm, h: zone.heightMm };
  }, [zone, layout]);

  // Rotation d'affichage : le haut du produit en haut de l'écran, même si le patron est déplié tête en bas.
  const rotation = layout?.upRotation ?? 0;
  const mirror = layout?.mirror ?? false;
  const sideways = rotation === 90 || rotation === 270;
  const fit =
    content && size.w > 0
      ? Math.max(0.01, Math.min((size.w - MARGIN * 2) / (sideways ? content.h : content.w), (size.h - MARGIN * 2) / (sideways ? content.w : content.h)))
      : 0;
  const scale = fit * view.zoom;
  const map = useMemo(() => makeMapping(content, size, view, scale, rotation, mirror), [content, size, view, scale, rotation, mirror]);

  // Dessin : plan de travail, pièces (couleur du support), design découpé aux pièces, contours.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !zone || scale === 0) return;
    const pendingPattern = !layout && zone.meshName.split(",").some((n) => !n.trim().startsWith("print_zone_"));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(map.centerX, map.centerY);
    ctx.rotate((rotation * Math.PI) / 180);
    if (mirror) ctx.scale(-1, 1);
    ctx.scale(scale, scale);
    ctx.translate(-map.cx, -map.cy);

    const paths = layout && layout.triangles.length > 0 ? layoutPaths(layout) : null;
    const sheet = new Path2D();
    sheet.rect(0, 0, zone.widthMm, zone.heightMm);
    const pieces = paths?.fill ?? sheet;

    if (pendingPattern) return; // on n'affiche pas une feuille vide trompeuse
    // Contour des pièces : on trace tous les triangles en trait épais, puis on remplit par-dessus.
    // Seule la moitié extérieure du trait reste visible : c'est le bord de la pièce. Plus robuste que
    // la recherche des bords libres, qui échoue sur les modèles à double paroi (intérieur + extérieur).
    if (!preview) {
      ctx.lineJoin = "round";
      ctx.lineWidth = 2.5 / scale;
      ctx.strokeStyle = "rgba(29,26,57,.32)";
      ctx.stroke(pieces);
    }
    ctx.fillStyle = supportHex;
    ctx.fill(pieces);

    const images = new Map<string, CanvasImageSource>();
    for (const l of design?.layers ?? []) {
      const e = imageRegistry.get(l.id);
      if (e) images.set(l.id, e.image);
    }
    // Le compositeur dessine en px : on lui donne 1 px = 1 mm, la transformation fait le reste.
    ctx.save();
    ctx.clip(pieces);
    renderZone({ ctx, design: design ? { ...design, background: undefined } : undefined, widthMm: zone.widthMm, heightMm: zone.heightMm, pxPerMm: 1, images, clear: false, mirror });
    ctx.restore();

    if (!preview) {
      if (!paths) {
        ctx.lineWidth = 1 / scale;
        ctx.strokeStyle = "rgba(29,26,57,.28)";
        ctx.stroke(sheet);
      }
      if (zone.safeMarginMm > 0 && !paths) {
        ctx.setLineDash([4 / scale, 4 / scale]);
        ctx.strokeStyle = "rgba(108,71,255,.45)";
        ctx.strokeRect(zone.safeMarginMm, zone.safeMarginMm, zone.widthMm - 2 * zone.safeMarginMm, zone.heightMm - 2 * zone.safeMarginMm);
        ctx.setLineDash([]);
      }
    }
  }, [zone, design, layout, scale, map, rotation, mirror, size, supportHex, imagesVersion, preview]);

  const toMm = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const rect = wrapRef.current!.getBoundingClientRect();
      return map.toMm(e.clientX - rect.left, e.clientY - rect.top);
    },
    [map],
  );

  const zoomAt = useCallback(
    (nextZoom: number, clientX?: number, clientY?: number) => {
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect || clientX === undefined || clientY === undefined) {
        store.getState().setView({ zoom: z });
        return;
      }
      // Zoom centré sur le curseur : le point sous la souris ne bouge pas.
      const k = z / view.zoom;
      const cx = clientX - rect.left - size.w / 2;
      const cy = clientY - rect.top - size.h / 2;
      store.getState().setView({ zoom: z, panX: cx - (cx - view.panX) * k, panY: cy - (cy - view.panY) * k });
    },
    [store, view, size],
  );

  const panning = tool === "hand" || spaceDown;

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!zone) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size === 2) {
      // Deux doigts : zoom par pincement (on abandonne le geste en cours).
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
      if (drag.current && drag.current.mode !== "pan") gesture.end(drag.current.id);
      drag.current = null;
      return;
    }
    if (panning || e.button === 1) {
      drag.current = { mode: "pan", startX: e.clientX, startY: e.clientY, panX: view.panX, panY: view.panY };
      return;
    }
    const p = toMm(e);
    const hit = preview ? undefined : hitTest(design?.layers ?? [], p.x, p.y, 3 / scale);
    store.getState().select(hit?.id ?? null);
    if (!hit) {
      // Clic dans le vide : on déplace le plan de travail.
      drag.current = { mode: "pan", startX: e.clientX, startY: e.clientY, panX: view.panX, panY: view.panY };
      return;
    }
    drag.current = { mode: "move", id: hit.id, dx: hit.xMm - p.x, dy: hit.yMm - p.y };
    gesture.begin(hit.id);
  };

  const onHandleDown = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
    const mode = e.currentTarget.dataset.handle === "rotate" ? "rotate" : "resize";
    const layer = design?.layers.find((l) => l.id === selectedId);
    if (!layer) return;
    wrapRef.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = toMm(e);
    if (mode === "rotate") drag.current = { mode: "rotate", id: layer.id };
    else
      drag.current = {
        mode: "resize",
        id: layer.id,
        startDist: Math.hypot(p.x - layer.xMm, p.y - layer.yMm) || 1,
        startW: layer.kind === "image" ? layer.wMm : 0,
        startH: layer.kind === "image" ? layer.hMm : 0,
        startSize: layer.kind === "text" ? layer.sizeMm : 0,
      };
    gesture.begin(layer.id);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt(pinch.current.zoom * (d / pinch.current.dist), (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    const d = drag.current;
    if (!d || !zone) return;
    if (d.mode === "pan") {
      store.getState().setView({ panX: d.panX + e.clientX - d.startX, panY: d.panY + e.clientY - d.startY });
      return;
    }
    const p = toMm(e);
    const layer = store.getState().config.zones[zone.slug]?.layers.find((l) => l.id === d.id);
    if (!layer) return;
    const update = store.getState().updateLayer;

    if (d.mode === "move") {
      let x = p.x + d.dx;
      let y = p.y + d.dy;
      // Magnétisme : centre de la pièce sous l'élément (ou centre de la zone).
      const island = islandAt(layout, x, y);
      const cx = island ? island.x + island.w / 2 : zone.widthMm / 2;
      const cy = island ? island.y + island.h / 2 : zone.heightMm / 2;
      const tol = SNAP_PX / scale;
      const sx = snap && Math.abs(x - cx) < tol;
      const sy = snap && Math.abs(y - cy) < tol;
      if (sx) x = cx;
      if (sy) y = cy;
      setGuides({ x: sx ? cx : null, y: sy ? cy : null });
      update(d.id, { xMm: round(x), yMm: round(y) });
    } else if (d.mode === "resize") {
      const k = Math.max(0.03, Math.hypot(p.x - layer.xMm, p.y - layer.yMm) / d.startDist);
      if (layer.kind === "image") update(d.id, { wMm: round(d.startW * k), hMm: round(d.startH * k) });
      else update(d.id, { sizeMm: round(Math.max(1, d.startSize * k)) });
    } else {
      let deg = (Math.atan2(p.y - layer.yMm, p.x - layer.xMm) * 180) / Math.PI - 90;
      if (deg > 180) deg -= 360;
      if (deg < -180) deg += 360;
      // Aimanté tous les 15° (Maj : rotation libre)
      if (!e.shiftKey) {
        const snapped = Math.round(deg / 15) * 15;
        if (Math.abs(snapped - deg) < 4) deg = snapped;
      }
      update(d.id, { rotationDeg: Math.round(deg) });
    }
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setGuides({ x: null, y: null });
    if (d.mode !== "pan") gesture.end(d.id);
  };

  // Molette : Ctrl/⌘ + molette (ou pincement du pavé tactile) = zoom ; molette seule = déplacement.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = store.getState();
      if (e.ctrlKey || e.metaKey) zoomAt(s.view.zoom * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
      else s.setView({ panX: s.view.panX - e.deltaX, panY: s.view.panY - e.deltaY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [store, zoomAt]);

  // Clavier : flèches (1 mm, Maj = 10 mm), Suppr, Échap, Ctrl+Z / Ctrl+Y, Espace maintenu = main.
  useEffect(() => {
    const isField = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
    };
    const onKey = (e: KeyboardEvent) => {
      if (isField(e.target)) return;
      const s = store.getState();
      if (e.code === "Space") {
        e.preventDefault();
        setSpaceDown(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else history.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        history.redo();
        return;
      }
      if (!s.selectedId) return;
      const layer = Object.values(s.config.zones)
        .flatMap((d) => d.layers)
        .find((l) => l.id === s.selectedId);
      if (!layer) return;
      const step = e.shiftKey ? 10 : 1;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const mv = moves[e.key];
      if (mv) {
        e.preventDefault();
        // Les flèches suivent l'écran, même si le gabarit est pivoté.
        const d = unrotate(mv[0], mv[1], rotationRef.current, mirrorRef.current);
        s.updateLayer(layer.id, { xMm: round(layer.xMm + d.x), yMm: round(layer.yMm + d.y) });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        s.removeLayer(layer.id);
      } else if (e.key === "Escape") {
        s.select(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [store, history]);

  const selected = preview ? undefined : design?.layers.find((l) => l.id === selectedId);
  useEffect(() => {
    rotationRef.current = rotation;
    mirrorRef.current = mirror;
  }, [rotation, mirror]);
  // Surface du produit (pas un patch print_zone_*) : le patron arrive avec le modèle 3D.
  const awaitingPattern = !!zone && !layout && zone.meshName.split(",").some((n) => !n.trim().startsWith("print_zone_"));

  return (
    <div
      ref={wrapRef}
      className={cn("relative touch-none overflow-hidden select-none", panning ? "cursor-grab active:cursor-grabbing" : "cursor-default", className)}
      data-testid="zone-editor"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {!zone ? (
        <p className="grid h-full place-items-center text-sm text-muted-foreground">Ce produit n&apos;a pas encore de zone de personnalisation.</p>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            className="absolute inset-0"
            style={{ width: size.w, height: size.h }}
            role="img"
            aria-label={`Patron « ${zone.name} », ${zone.widthMm} × ${zone.heightMm} mm`}
          />
          {awaitingPattern ? (
            <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm font-medium text-muted-foreground" role="status">
              Chargement du patron…
            </p>
          ) : null}
          {guides.x !== null || guides.y !== null ? (
            <svg aria-hidden className="pointer-events-none absolute inset-0" width={size.w} height={size.h}>
              {guides.x !== null ? <GuideLine a={map.toScreen(guides.x, -1e5)} b={map.toScreen(guides.x, 1e5)} /> : null}
              {guides.y !== null ? <GuideLine a={map.toScreen(-1e5, guides.y)} b={map.toScreen(1e5, guides.y)} /> : null}
            </svg>
          ) : null}
          {selected && scale > 0 ? (
            <SelectionBox
              layer={selected}
              scale={scale}
              map={map}
              rotation={rotation}
              mirror={mirror}
              onHandleDown={onHandleDown}
              onReplaceImage={onReplaceImage}
              zone={zone}
              layout={layout}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function SelectionBox({
  layer,
  scale,
  map,
  rotation,
  mirror,
  onHandleDown,
  onReplaceImage,
  zone,
  layout,
}: {
  layer: Layer;
  scale: number;
  map: Mapping;
  rotation: number;
  mirror: boolean;
  onHandleDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onReplaceImage?: (layerId: string) => void;
  zone: PrintZoneSpec;
  layout: UvLayout | undefined;
}) {
  const store = useConfiguratorStore();
  const b = layerBox(layer);
  const w = b.wMm * scale;
  const h = b.hMm * scale;
  const c = map.toScreen(layer.xMm, layer.yMm);
  const left = c.x - w / 2;
  const top = c.y - h / 2;
  // Angle affiché : le miroir du patron inverse le sens de rotation des éléments.
  const shown = mirror ? rotation - layer.rotationDeg : rotation + layer.rotationDeg;
  // Hauteur à l'écran de la boîte pivotée, pour poser la barre d'outils juste au-dessus.
  const rad = (shown * Math.PI) / 180;
  const halfH = (Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad))) / 2;
  const corner = "pointer-events-auto absolute size-3 rounded-full border-2 border-select bg-white touch-none cursor-nwse-resize";
  const s = store.getState();
  const island = islandAt(layout, layer.xMm, layer.yMm);

  const center = () =>
    s.updateLayer(layer.id, {
      xMm: island ? round(island.x + island.w / 2) : zone.widthMm / 2,
    });

  return (
    <>
      {/* Barre d'outils de l'élément, au-dessus de la sélection (comme dans les éditeurs de maquettes) */}
      <div
        className="pointer-events-auto absolute z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-xl border bg-white p-1 shadow-md"
        style={{ left: c.x, top: Math.max(4, c.y - halfH - 58) }}
        onPointerDown={(e) => e.stopPropagation()}
        role="toolbar"
        aria-label="Actions sur l'élément"
      >
        {layer.kind === "image" && onReplaceImage ? (
          <ToolButton label="Remplacer l'image" onClick={() => onReplaceImage(layer.id)}>
            <RefreshCw />
          </ToolButton>
        ) : null}
        {layer.kind === "image" ? (
          <ToolButton label="Retourner" onClick={() => s.updateLayer(layer.id, { flipX: !layer.flipX })}>
            <FlipHorizontal2 />
          </ToolButton>
        ) : null}
        <ToolButton label="Centrer sur la pièce" onClick={center}>
          <AlignHorizontalJustifyCenter />
        </ToolButton>
        <ToolButton label="Mettre au premier plan" onClick={() => s.moveLayer(layer.id, "up")}>
          <ArrowUpToLine />
        </ToolButton>
        <ToolButton label="Dupliquer" onClick={() => s.duplicateLayer(layer.id)}>
          <Copy />
        </ToolButton>
        <span className="mx-0.5 h-5 w-px bg-border" aria-hidden />
        <ToolButton label="Supprimer" onClick={() => s.removeLayer(layer.id)} danger>
          <Trash2 />
        </ToolButton>
      </div>

      <div className="pointer-events-none absolute z-10" style={{ left, top, width: w, height: h, transform: `rotate(${shown}deg)` }}>
        <div className="absolute -inset-px border-[1.5px] border-select" />
        <span data-handle="resize" aria-label="Redimensionner" role="button" className={cn(corner, "-top-1.5 -left-1.5")} onPointerDown={onHandleDown} />
        <span data-handle="resize" aria-hidden className={cn(corner, "-top-1.5 -right-1.5 cursor-nesw-resize")} onPointerDown={onHandleDown} />
        <span data-handle="resize" aria-hidden className={cn(corner, "-bottom-1.5 -left-1.5 cursor-nesw-resize")} onPointerDown={onHandleDown} />
        <span data-handle="resize" aria-hidden className={cn(corner, "-right-1.5 -bottom-1.5")} onPointerDown={onHandleDown} />
        <button
          type="button"
          data-handle="rotate"
          aria-label="Faire pivoter"
          className="pointer-events-auto absolute -bottom-10 left-1/2 grid size-7 -translate-x-1/2 cursor-grab touch-none place-items-center rounded-full border bg-white shadow-sm"
          onPointerDown={onHandleDown}
        >
          <RotateCw className="size-3.5 text-brand-900" aria-hidden />
        </button>
      </div>
    </>
  );
}

/** Passage repère zone (mm) <-> écran (px), avec zoom, déplacement et rotation d'affichage. */
interface Mapping {
  cx: number;
  cy: number;
  centerX: number;
  centerY: number;
  toScreen: (x: number, y: number) => { x: number; y: number };
  toMm: (sx: number, sy: number) => { x: number; y: number };
}

function makeMapping(
  content: { x: number; y: number; w: number; h: number } | null,
  size: { w: number; h: number },
  view: { panX: number; panY: number },
  scale: number,
  rotation: number,
  mirror: boolean,
): Mapping {
  const cx = content ? content.x + content.w / 2 : 0;
  const cy = content ? content.y + content.h / 2 : 0;
  const centerX = size.w / 2 + view.panX;
  const centerY = size.h / 2 + view.panY;
  const a = (rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return {
    cx,
    cy,
    centerX,
    centerY,
    toScreen: (x, y) => {
      const dx = (mirror ? cx - x : x - cx) * scale;
      const dy = (y - cy) * scale;
      return { x: centerX + dx * cos - dy * sin, y: centerY + dx * sin + dy * cos };
    },
    toMm: (sx, sy) => {
      const d = unrotate((sx - centerX) / (scale || 1), (sy - centerY) / (scale || 1), rotation, mirror);
      return { x: cx + d.x, y: cy + d.y };
    },
  };
}

/** Transformation inverse d'un vecteur écran vers le repère de la zone (rotation puis miroir éventuel). */
function unrotate(x: number, y: number, rotation: number, mirror = false) {
  const a = (-rotation * Math.PI) / 180;
  const rx = x * Math.cos(a) - y * Math.sin(a);
  const ry = x * Math.sin(a) + y * Math.cos(a);
  return { x: mirror ? -rx : rx, y: ry };
}

function GuideLine({ a, b }: { a: { x: number; y: number }; b: { x: number; y: number } }) {
  return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--danger)" strokeWidth={1} />;
}

function ToolButton({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "grid size-9 place-items-center rounded-lg transition-colors [&_svg]:size-[18px]",
        danger ? "text-danger hover:bg-danger/10" : "text-brand-900 hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}

export type { PrintZoneSpec };
