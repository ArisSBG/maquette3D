"use client";

import { useState } from "react";
import { Check, Copy, Download, Loader2, Save, Share2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfigurator, useConfiguratorStore } from "./context";
import {
  detectPlatform,
  downloadBlob,
  exportViews,
  fetchViewFiles,
  PersistError,
  saveMockup,
  VIEW_FILE_NAMES,
  zipFiles,
  type ViewSet,
} from "./persist";
import type { ConfiguratorProduct } from "./types";
import type { CaptureAngle } from "./capture";

type Phase =
  | { kind: "idle" }
  | { kind: "busy"; label: string }
  | { kind: "error"; message: string }
  | { kind: "ready"; views: ViewSet; files: File[] };

/** URL publique du site (identique au rendu serveur et navigateur : pas d'écart d'hydratation). */
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");

const VIEW_LABELS: Record<CaptureAngle, string> = { FRONT: "Avant", RIGHT: "Droite", BACK: "Arrière", LEFT: "Gauche" };

/**
 * Enregistrer la maquette (référence MQ- + lien partageable) et télécharger les 4 vues filigranées.
 * Téléchargement : ZIP sur ordinateur et iPhone, images séparées sur Android (les ZIP s'ouvrent mal
 * dans les galeries Android). Sur iPhone, le partage natif est déclenché par un clic dédié, une fois
 * les fichiers prêts : Safari refuse un partage lancé après une attente réseau.
 */
export function SaveSharePanel({ product, captureSize }: { product: ConfiguratorProduct; captureSize?: number }) {
  const store = useConfiguratorStore();
  const mockup = useConfigurator((s) => s.mockup);
  const dirty = useConfigurator((s) => s.config !== s.savedConfig);
  const layerCount = useConfigurator((s) => Object.values(s.config.zones).reduce((n, d) => n + d.layers.length, 0));
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [copied, setCopied] = useState(false);
  const busy = phase.kind === "busy";

  const shareUrl = mockup ? `${SITE_URL}/m/${mockup.token}` : null;

  const run = async (task: () => Promise<void>) => {
    try {
      await task();
    } catch (e) {
      setPhase({ kind: "error", message: e instanceof PersistError ? e.message : "Une erreur est survenue. Vérifiez votre connexion et réessayez." });
    }
  };

  const save = () =>
    run(async () => {
      setPhase({ kind: "busy", label: "Enregistrement…" });
      await saveMockup(store, product.id, (label) => setPhase({ kind: "busy", label }));
      setPhase({ kind: "idle" });
    });

  const exportAll = () =>
    run(async () => {
      setPhase({ kind: "busy", label: "Enregistrement…" });
      // L'export porte toujours sur la version enregistrée.
      const saved = !mockup?.canEdit || dirty ? await saveMockup(store, product.id, (label) => setPhase({ kind: "busy", label })) : mockup;
      setPhase({ kind: "busy", label: "Préparation des 4 vues…" });
      const views = await exportViews(saved.token, captureSize ?? 1600);
      setPhase({ kind: "busy", label: "Récupération des images…" });
      const files = await fetchViewFiles(saved.reference, views);
      setPhase({ kind: "ready", views, files });
    });

  const deliver = async (files: File[]) => {
    const platform = detectPlatform();
    const reference = store.getState().mockup?.reference ?? "maquette";
    if (platform === "android") {
      for (const f of files) {
        downloadBlob(f, f.name);
        await new Promise((r) => setTimeout(r, 400)); // laisse Chrome enchaîner les téléchargements
      }
      return;
    }
    if (platform === "ios" && navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files, title: `Maquette ${reference}` });
        return;
      } catch {
        /* partage annulé : on propose le ZIP */
      }
    }
    downloadBlob(await zipFiles(files), `${reference}-vues.zip`);
  };

  const copyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* presse-papiers refusé : le lien reste sélectionnable */
    }
  };

  return (
    <div className="space-y-3" aria-live="polite">
      {mockup ? (
        <div className="space-y-2 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Référence <span className="tabular font-bold text-chart-blue">{mockup.reference}</span>
            </p>
            {mockup.canEdit && !dirty ? (
              <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <Check className="size-3.5" aria-hidden /> Enregistrée
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={shareUrl ?? ""}
              aria-label="Lien de la maquette"
              onFocus={(e) => e.currentTarget.select()}
              className="tabular h-9 min-w-0 flex-1 rounded-md border border-input bg-muted/40 px-2 text-xs"
            />
            <Button type="button" variant="outline" size="sm" onClick={copyLink}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copié" : "Copier"}
            </Button>
          </div>
          {!mockup.canEdit ? <p className="text-xs text-muted-foreground">Maquette partagée : vos changements seront enregistrés dans une nouvelle maquette.</p> : null}
        </div>
      ) : null}

      <div className="grid gap-2">
        {!mockup || dirty || !mockup.canEdit ? (
          <Button type="button" onClick={save} disabled={busy || layerCount === 0} size="lg">
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
            {!mockup ? "Enregistrer ma maquette" : mockup.canEdit ? "Enregistrer les modifications" : "Enregistrer une copie"}
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={exportAll} disabled={busy || layerCount === 0} size="lg">
          <Download aria-hidden /> Télécharger les 4 vues
        </Button>
        {layerCount === 0 ? <p className="text-xs text-muted-foreground">Ajoutez un logo ou un texte pour enregistrer votre maquette.</p> : null}
      </div>

      {phase.kind === "busy" ? (
        <p className="flex items-center gap-2 text-sm font-medium text-chart-blue" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden /> {phase.label}
        </p>
      ) : null}
      {phase.kind === "error" ? (
        <p role="alert" className="flex items-start gap-2 rounded-md bg-chart-red/10 px-3 py-2 text-sm font-medium text-chart-red-700">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {phase.message}
        </p>
      ) : null}

      {phase.kind === "ready" ? (
        <div className="space-y-3 rounded-xl border border-chart-yellow bg-chart-yellow-100/40 p-3">
          <p className="text-sm font-bold text-chart-blue">Vos 4 vues sont prêtes</p>
          <ul className="grid grid-cols-4 gap-1.5">
            {(Object.keys(VIEW_LABELS) as CaptureAngle[]).map((a) => (
              <li key={a} className="space-y-0.5 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- vue filigranée générée par le serveur */}
                <img src={phase.views[a]} alt={`Vue ${VIEW_LABELS[a].toLowerCase()}`} className="aspect-square w-full rounded-md border bg-white object-cover" />
                <span className="text-[11px] text-muted-foreground">{VIEW_LABELS[a]}</span>
              </li>
            ))}
          </ul>
          <Button type="button" className="w-full" onClick={() => void deliver(phase.files)}>
            {detectPlatform() === "ios" ? <Share2 aria-hidden /> : <Download aria-hidden />}
            {detectPlatform() === "android" ? "Enregistrer les 4 images" : detectPlatform() === "ios" ? "Enregistrer ou partager" : "Télécharger le ZIP"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Fichiers : {Object.values(VIEW_FILE_NAMES).map((n) => `${store.getState().mockup?.reference}-${n}.png`).join(", ")}. Les vues portent le filigrane CHART.
          </p>
        </div>
      ) : null}
    </div>
  );
}
