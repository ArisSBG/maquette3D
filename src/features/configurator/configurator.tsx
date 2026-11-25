"use client";

/**
 * Configurateur façon studio : outils à gauche, gabarit 2D de la zone au centre,
 * aperçu 3D synchronisé à droite. Sur mobile : bascule « Gabarit / 3D » et outils en dessous.
 * Un seul canvas WebGL : l'aperçu 3D reste monté quand il est masqué.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Layers3, Loader2, Magnet, RotateCcw, Shirt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { detectQuality, isWebGLAvailable, type QualityProfile } from "@/components/three/webgl";
import { contrastInk } from "@/lib/color";
import { registerFontFamilies } from "@/lib/compositor/render-zone";
import { cn } from "@/lib/utils";
import { ConfiguratorProvider, useConfigurator, useConfiguratorStore } from "./context";
import { FONT_CSS_FAMILIES } from "./fonts";
import { ColorPicker, OptionsPicker, QuantityAndPrice } from "./product-panel";
import { EditorToolbar } from "./editor-toolbar";
import { LibraryPanel, type LibraryPanelHandle } from "./library-panel";
import { LayerProperties, LayersList } from "./tools-panel";
import type { MockupConfig } from "@/lib/schemas/mockup-config";
import { loadSavedImages } from "./persist";
import { SaveSharePanel } from "./save-share-panel";
import type { SavedMockup } from "./store";
import type { ConfiguratorProduct } from "./types";
import { ZoneEditor2D } from "./zone-editor-2d";

const ConfiguratorScene = dynamic(() => import("./configurator-scene"), { ssr: false });

registerFontFamilies(FONT_CSS_FAMILIES);

export interface SavedMockupData {
  mockup: SavedMockup;
  config: MockupConfig;
  /** uploadId → URL signée du logo */
  uploads: Record<string, string>;
}

export function Configurator({
  product,
  saved,
  review = false,
}: {
  product: ConfiguratorProduct;
  saved?: SavedMockupData | null;
  /** Consultation par l'équipe (back office) : pas de sauvegarde ni d'export côté client */
  review?: boolean;
}) {
  const savedColor = saved ? product.colors.find((c) => c.id === saved.config.colorId) : undefined;
  const defaultColor = savedColor ?? product.colors.find((c) => c.isDefault) ?? product.colors[0];
  const init = useMemo(
    () => ({
      zones: product.zones,
      uvLayouts: product.uvLayouts,
      colorId: defaultColor?.id ?? null,
      options: Object.fromEntries(
        product.options.flatMap((o) => {
          const v = o.values.find((x) => x.isDefault) ?? o.values[0];
          return v ? [[o.code, v.id]] : [];
        }),
      ),
      quantity: product.minQuantity,
      defaultInk: contrastInk(defaultColor?.hex ?? "#FFFFFF"),
      supportHex: defaultColor?.hex ?? "#FFFFFF",
      config: saved?.config ?? null,
      mockup: saved?.mockup ?? null,
    }),
    [product, defaultColor, saved],
  );

  return (
    <ConfiguratorProvider init={init}>
      {saved ? <SavedImagesLoader saved={saved} /> : null}
      <Workspace product={product} review={review} />
    </ConfiguratorProvider>
  );
}

/** Charge une fois les logos d'une maquette enregistrée. */
function SavedImagesLoader({ saved }: { saved: SavedMockupData }) {
  const store = useConfiguratorStore();
  useEffect(() => {
    void loadSavedImages(store, saved.config, saved.uploads);
  }, [store, saved]);
  return null;
}

type View = "2d" | "3d";

/**
 * Disposition façon studio de maquettes :
 * - à gauche : import d'images + bibliothèque, puis réglages de l'élément sélectionné ;
 * - au centre : le patron sur le plan de travail, barre d'outils flottante en bas ;
 * - à droite : « Sauvegarder », aperçu 3D synchronisé, couleur, options et prix.
 * Sur mobile : bascule « Patron / 3D », puis les panneaux les uns sous les autres.
 */
function Workspace({ product, review }: { product: ConfiguratorProduct; review: boolean }) {
  const [view, setView] = useState<View>("2d");
  // Élément sélectionné encore présent (après « Annuler », il peut avoir disparu).
  const selectedId = useConfigurator((s) => (s.selectedId && Object.values(s.config.zones).some((d) => d.layers.some((l) => l.id === s.selectedId)) ? s.selectedId : null));
  const library = useRef<LibraryPanelHandle>(null);
  const multiZone = product.zones.length > 1;

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)_340px] lg:items-start lg:gap-5">
      {/* Mobile : bascule patron / 3D */}
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <ViewSwitch view={view} onChange={setView} />
      </div>

      {/* Plan de travail */}
      <section
        aria-label="Patron du produit"
        className={cn(
          "relative h-[min(64vh,600px)] overflow-hidden rounded-3xl bg-muted lg:col-start-2 lg:row-start-1 lg:block lg:h-[calc(100dvh-170px)] lg:min-h-[560px]",
          view === "3d" && "max-lg:hidden",
        )}
      >
        <div className="pointer-events-none absolute top-3 right-3 left-3 z-10 flex items-start justify-between gap-2">
          <div className="pointer-events-auto">{multiZone ? <ZoneTabs /> : <ZoneTitle />}</div>
          <div className="pointer-events-auto">
            <SnapToggle />
          </div>
        </div>
        <ZoneEditor2D className="absolute inset-0" onReplaceImage={(id) => library.current?.replace(id)} />
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
          <EditorToolbar className="pointer-events-auto max-w-full overflow-x-auto" />
        </div>
      </section>

      {/* Colonne de droite (mobile : aperçu 3D à la place du patron, la 3D reste montée : un seul contexte WebGL) */}
      <div className="space-y-4 lg:col-start-3 lg:row-start-1">
        {!review ? (
          <div className="hidden lg:block">
            <SaveSharePanel product={product} />
          </div>
        ) : null}
        <div className={cn(view === "2d" && "max-lg:pointer-events-none max-lg:fixed max-lg:-left-[9999px] max-lg:w-[320px]")}>
          <Preview3D product={product} hiddenOnMobile={view === "2d"} />
        </div>
        <div className="hidden space-y-5 rounded-3xl border bg-card p-4 lg:block">
          <ColorPicker product={product} />
          <OptionsPicker product={product} />
          <QuantityAndPrice product={product} />
        </div>
      </div>

      {/* Colonne de gauche */}
      <aside className="space-y-4 lg:col-start-1 lg:row-start-1" aria-label="Images et réglages">
        <div className="rounded-3xl border bg-card p-4">
          <LibraryPanel ref={library} />
        </div>
        {selectedId ? (
          <div className="rounded-3xl border bg-card p-4">
            <Section title="Élément sélectionné">
              <LayerProperties />
            </Section>
          </div>
        ) : (
          <div className="rounded-3xl border bg-card p-4">
            <Section title="Éléments" icon={<Layers3 className="size-4" aria-hidden />}>
              <LayersList />
            </Section>
          </div>
        )}
      </aside>

      {/* Produit et sauvegarde (mobile) */}
      <div className="space-y-5 rounded-3xl border bg-card p-4 lg:hidden">
        <ColorPicker product={product} />
        <OptionsPicker product={product} />
        <QuantityAndPrice product={product} />
        {!review ? <SaveSharePanel product={product} /> : null}
      </div>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-brand">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function ZoneTabs() {
  const zones = useConfigurator((s) => s.zones);
  const active = useConfigurator((s) => s.activeZone);
  const designs = useConfigurator((s) => s.config.zones);
  const counts = Object.fromEntries(Object.entries(designs).map(([k, d]) => [k, d.layers.length]));
  const store = useConfiguratorStore();
  if (zones.length === 0) return null;
  return (
    <div role="tablist" aria-label="Zones à personnaliser" className="flex gap-1 overflow-x-auto rounded-xl border bg-white p-1 shadow-sm">
      {zones.map((z) => (
        <button
          key={z.slug}
          role="tab"
          type="button"
          aria-selected={z.slug === active}
          onClick={() => store.getState().setActiveZone(z.slug)}
          className={cn(
            "flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors",
            z.slug === active ? "bg-brand-50 text-brand" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {z.name}
          {counts[z.slug] ? <span className="tabular grid size-5 place-items-center rounded-full bg-select text-[11px] font-bold text-brand-900">{counts[z.slug]}</span> : null}
        </button>
      ))}
    </div>
  );
}

function ZoneTitle() {
  const zone = useConfigurator((s) => s.zones.find((z) => z.slug === s.activeZone));
  if (!zone) return <span />;
  return (
    <p className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold text-brand-900 shadow-sm">
      {zone.name}{" "}
      <span className="tabular font-medium text-muted-foreground">
        {zone.widthMm} × {zone.heightMm} mm
      </span>
    </p>
  );
}

function SnapToggle() {
  const snap = useConfigurator((s) => s.snap);
  const store = useConfiguratorStore();
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={cn("size-10 rounded-xl bg-white", snap && "border-select bg-select-100 text-select")}
      aria-pressed={snap}
      aria-label="Magnétisme de centrage"
      title="Magnétisme de centrage"
      onClick={() => store.getState().toggleSnap()}
    >
      <Magnet aria-hidden />
    </Button>
  );
}

function ViewSwitch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div role="tablist" aria-label="Affichage" className="inline-flex rounded-xl bg-muted p-1">
      {(
        [
          ["2d", "Patron", Shirt],
          ["3d", "Aperçu 3D", Box],
        ] as const
      ).map(([v, label, Icon]) => (
        <button
          key={v}
          role="tab"
          type="button"
          aria-selected={view === v}
          onClick={() => onChange(v)}
          className={cn("flex min-h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold", view === v ? "bg-white text-brand shadow-sm" : "text-muted-foreground")}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

type Support = { status: "checking" } | { status: "ok"; quality: QualityProfile } | { status: "unsupported" } | { status: "lost" };

/**
 * Démarre la 3D au bon moment. Grand écran : tout de suite (elle est affichée à côté du patron).
 * Mobile en vue patron : une fois la page au repos (patron affiché, scripts exécutés), pour ne pas
 * disputer le réseau et le processeur au gabarit 2D ; immédiatement si le client ouvre l'aperçu 3D.
 * Toujours démarrée à terme : l'export des 4 vues en a besoin.
 */
function useDeferredStart(deferOnMobile: boolean) {
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (started) return;
    const desktop = window.matchMedia("(min-width: 1024px)").matches;
    if (desktop || !deferOnMobile) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStarted(true);
      return;
    }
    const start = () => setStarted(true);
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(start, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(start, 1500);
    return () => clearTimeout(t);
  }, [deferOnMobile, started]);
  return started;
}

function Preview3D({ product, hiddenOnMobile }: { product: ConfiguratorProduct; hiddenOnMobile: boolean }) {
  const colorId = useConfigurator((s) => s.config.colorId);
  const color = product.colors.find((c) => c.id === colorId) ?? product.colors[0];
  const [support, setSupport] = useState<Support>({ status: "checking" });
  const [ready, setReady] = useState(false);
  const [key, setKey] = useState(0);
  const started = useDeferredStart(hiddenOnMobile);

  useEffect(() => {
    if (!started) return;
    // Détection WebGL : possible seulement dans le navigateur, après l'hydratation (une seule fois).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupport(isWebGLAvailable() ? { status: "ok", quality: detectQuality() } : { status: "unsupported" });
  }, [started]);
  const onReady = useCallback(() => setReady(true), []);
  const onLost = useCallback(() => setSupport({ status: "lost" }), []);

  if (!product.modelUrl || support.status === "unsupported") {
    return (
      <div className="grid aspect-square place-items-center rounded-2xl bg-gradient-to-br from-brand-50 to-white p-6 text-center text-sm text-muted-foreground" data-viewer-state="fallback">
        L&apos;aperçu 3D n&apos;est pas disponible sur cet appareil. Le patron reste utilisable : vous pouvez placer vos visuels et enregistrer la maquette.
      </div>
    );
  }

  return (
    <div
      className="relative aspect-square overflow-hidden rounded-3xl border bg-[radial-gradient(ellipse_at_50%_30%,#f7f7f9_0%,#e4e5ea_70%,#d6d8de_100%)]"
      data-viewer-state={support.status === "ok" ? (ready ? "ready" : "loading") : support.status}
    >
      {support.status === "ok" ? (
        <ConfiguratorScene
          key={key}
          quality={support.quality}
          modelUrl={product.modelUrl}
          fitKey={product.slug}
          color={color?.hex ?? "#FFFFFF"}
          material={color?.material}
          onReady={onReady}
          onContextLost={onLost}
        />
      ) : null}
      {support.status === "lost" ? (
        <div className="absolute inset-0 grid place-items-center bg-white/85 p-6 text-center">
          <div className="space-y-3">
            <p className="font-bold text-brand">L&apos;aperçu 3D s&apos;est interrompu.</p>
            <p className="text-sm text-muted-foreground">Votre maquette est conservée.</p>
            <Button
              onClick={() => {
                setReady(false);
                setKey((k) => k + 1);
                setSupport(isWebGLAvailable() ? { status: "ok", quality: detectQuality() } : { status: "unsupported" });
              }}
            >
              <RotateCcw aria-hidden /> Relancer la 3D
            </Button>
          </div>
        </div>
      ) : null}
      {support.status !== "lost" && !ready ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center" role="status">
          <span className="flex items-center gap-2 rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-brand shadow-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Chargement du modèle 3D…
          </span>
        </div>
      ) : null}
      <span className="pointer-events-none absolute top-3 right-3 rounded-lg bg-white/80 px-2 py-1 text-xs font-bold text-brand-900" aria-hidden>
        3D
      </span>
      {ready ? (
        <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-white/85 px-3 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground">
          Faites glisser pour tourner
        </p>
      ) : null}
    </div>
  );
}
