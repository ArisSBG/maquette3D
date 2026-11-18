"use client";

/**
 * Configurateur façon studio : outils à gauche, gabarit 2D de la zone au centre,
 * aperçu 3D synchronisé à droite. Sur mobile : bascule « Gabarit / 3D » et outils en dessous.
 * Un seul canvas WebGL : l'aperçu 3D reste monté quand il est masqué.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Box, Grid2x2Check, Layers3, Loader2, Magnet, Redo2, RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { detectQuality, isWebGLAvailable, type QualityProfile } from "@/components/three/webgl";
import { contrastInk } from "@/lib/color";
import { registerFontFamilies } from "@/lib/compositor/render-zone";
import { cn } from "@/lib/utils";
import { ConfiguratorProvider, useConfigurator, useConfiguratorStore, useHistory } from "./context";
import { FONT_CSS_FAMILIES } from "./fonts";
import { ColorPicker, OptionsPicker, QuantityAndPrice } from "./product-panel";
import { AddPanel, LayerProperties, LayersList } from "./tools-panel";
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

export function Configurator({ product, saved }: { product: ConfiguratorProduct; saved?: SavedMockupData | null }) {
  const savedColor = saved ? product.colors.find((c) => c.id === saved.config.colorId) : undefined;
  const defaultColor = savedColor ?? product.colors.find((c) => c.isDefault) ?? product.colors[0];
  const init = useMemo(
    () => ({
      zones: product.zones,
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
      <Workspace product={product} />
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

function Workspace({ product }: { product: ConfiguratorProduct }) {
  const [view, setView] = useState<View>("2d");
  const selectedId = useConfigurator((s) => s.selectedId);

  return (
    <div className="grid gap-4 lg:grid-cols-[290px_minmax(0,1fr)_minmax(300px,380px)] lg:items-start lg:gap-5">
      {/* Mobile : bascule gabarit / 3D */}
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <ViewSwitch view={view} onChange={setView} />
        <HistoryButtons />
      </div>

      {/* Gabarit 2D (« tapis de coupe ») */}
      <section
        aria-label="Gabarit de la zone"
        className={cn("relative h-[min(62vh,560px)] rounded-2xl bg-[#eef1f6] lg:col-start-2 lg:row-start-1 lg:block lg:h-[640px]", view === "3d" && "max-lg:hidden")}
      >
        <div className="absolute top-3 right-3 left-3 z-10 flex items-center justify-between gap-2">
          <ZoneTitle />
          <div className="flex items-center gap-1">
            <SnapToggle />
            <div className="hidden lg:block">
              <HistoryButtons />
            </div>
          </div>
        </div>
        <ZoneEditor2D className="absolute inset-0 pt-12" />
      </section>

      {/* Aperçu 3D synchronisé + réglages produit (desktop). Sur mobile, la 3D reste montée mais masquée
          en mode gabarit : un seul contexte WebGL, jamais recréé. */}
      <div className="space-y-4 lg:col-start-3 lg:row-start-1">
        <div className={cn(view === "2d" && "max-lg:pointer-events-none max-lg:fixed max-lg:-left-[9999px] max-lg:w-[320px]")}>
          <Preview3D product={product} />
        </div>
        <div className="hidden space-y-5 rounded-2xl border bg-card p-4 lg:block">
          <ColorPicker product={product} />
          <OptionsPicker product={product} />
          <QuantityAndPrice product={product} />
          <SaveSharePanel product={product} />
        </div>
      </div>

      {/* Outils */}
      <aside className="space-y-5 lg:col-start-1 lg:row-start-1" aria-label="Outils de personnalisation">
        <ZoneTabs />
        <Section title="Ajouter">
          <AddPanel />
        </Section>
        <Section title="Éléments de la zone" icon={<Layers3 className="size-4" aria-hidden />}>
          <LayersList />
        </Section>
        {selectedId ? (
          <Section title="Élément sélectionné">
            <LayerProperties />
          </Section>
        ) : null}
      </aside>

      {/* Produit (mobile) */}
      <div className="space-y-5 rounded-2xl border bg-card p-4 lg:hidden">
        <ColorPicker product={product} />
        <OptionsPicker product={product} />
        <QuantityAndPrice product={product} />
        <SaveSharePanel product={product} />
      </div>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-chart-blue">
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
    <div role="tablist" aria-label="Zones d'impression" className="flex gap-1 overflow-x-auto rounded-xl bg-muted p-1">
      {zones.map((z) => (
        <button
          key={z.slug}
          role="tab"
          type="button"
          aria-selected={z.slug === active}
          onClick={() => store.getState().setActiveZone(z.slug)}
          className={cn(
            "flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors",
            z.slug === active ? "bg-white text-chart-blue shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {z.name}
          {counts[z.slug] ? <span className="tabular grid size-5 place-items-center rounded-full bg-chart-yellow text-[11px] font-bold text-chart-blue-900">{counts[z.slug]}</span> : null}
        </button>
      ))}
    </div>
  );
}

function ZoneTitle() {
  const zone = useConfigurator((s) => s.zones.find((z) => z.slug === s.activeZone));
  if (!zone) return <span />;
  return (
    <p className="rounded-full bg-white/90 px-3 py-1 text-sm font-semibold text-chart-blue shadow-sm">
      {zone.name}{" "}
      <span className="tabular font-medium text-muted-foreground">
        {zone.widthMm} × {zone.heightMm} mm
      </span>
    </p>
  );
}

function HistoryButtons() {
  const h = useHistory();
  return (
    <div className="flex items-center gap-1">
      <Button type="button" variant="outline" size="icon" className="size-9 bg-white" aria-label="Annuler" title="Annuler (Ctrl+Z)" disabled={!h.canUndo} onClick={h.undo}>
        <Undo2 aria-hidden />
      </Button>
      <Button type="button" variant="outline" size="icon" className="size-9 bg-white" aria-label="Rétablir" title="Rétablir (Ctrl+Y)" disabled={!h.canRedo} onClick={h.redo}>
        <Redo2 aria-hidden />
      </Button>
    </div>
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
      className={cn("size-9 bg-white", snap && "border-chart-yellow bg-chart-yellow-100")}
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
          ["2d", "Gabarit", Grid2x2Check],
          ["3d", "Aperçu 3D", Box],
        ] as const
      ).map(([v, label, Icon]) => (
        <button
          key={v}
          role="tab"
          type="button"
          aria-selected={view === v}
          onClick={() => onChange(v)}
          className={cn("flex min-h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold", view === v ? "bg-white text-chart-blue shadow-sm" : "text-muted-foreground")}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

type Support = { status: "checking" } | { status: "ok"; quality: QualityProfile } | { status: "unsupported" } | { status: "lost" };

function Preview3D({ product }: { product: ConfiguratorProduct }) {
  const colorId = useConfigurator((s) => s.config.colorId);
  const color = product.colors.find((c) => c.id === colorId) ?? product.colors[0];
  const [support, setSupport] = useState<Support>({ status: "checking" });
  const [ready, setReady] = useState(false);
  const [key, setKey] = useState(0);

  useEffect(() => {
    // Détection WebGL : possible seulement dans le navigateur, après l'hydratation (une seule fois).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupport(isWebGLAvailable() ? { status: "ok", quality: detectQuality() } : { status: "unsupported" });
  }, []);
  const onReady = useCallback(() => setReady(true), []);
  const onLost = useCallback(() => setSupport({ status: "lost" }), []);

  if (!product.modelUrl || support.status === "unsupported") {
    return (
      <div className="grid aspect-square place-items-center rounded-2xl bg-gradient-to-br from-chart-blue-50 to-white p-6 text-center text-sm text-muted-foreground" data-viewer-state="fallback">
        L&apos;aperçu 3D n&apos;est pas disponible sur cet appareil. Le gabarit et la demande de devis restent utilisables.
      </div>
    );
  }

  return (
    <div
      className="relative aspect-square overflow-hidden rounded-2xl bg-[radial-gradient(ellipse_at_50%_35%,#ffffff_0%,#eef2f8_55%,#dfe6f1_100%)] lg:aspect-[4/5]"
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
            <p className="font-bold text-chart-blue">L&apos;aperçu 3D s&apos;est interrompu.</p>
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
          <span className="flex items-center gap-2 rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-chart-blue shadow-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Chargement du modèle 3D…
          </span>
        </div>
      ) : null}
      {ready ? (
        <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-white/85 px-3 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground">
          Tournez le produit · glissez un logo pour le déplacer
        </p>
      ) : null}
    </div>
  );
}
