"use client";

import { useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Info, Loader2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { OptimizeReport } from "@/lib/assets/report";
import { cn } from "@/lib/utils";

type Phase = { kind: "idle" } | { kind: "uploading"; pct: number } | { kind: "processing" } | { kind: "error"; message: string } | { kind: "done"; createdZones: number };

const MAX_MB = 60;

export function ModelUpload({ productId, hasModel }: { productId: string; hasModel: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [over, setOver] = useState(false);
  const busy = phase.kind === "uploading" || phase.kind === "processing";

  const send = (file: File) => {
    if (!file.name.toLowerCase().endsWith(".glb")) {
      setPhase({ kind: "error", message: "Le fichier doit être au format .glb (glTF binaire). Exportez-le depuis Blender : Fichier › Exporter › glTF 2.0 (.glb)." });
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setPhase({ kind: "error", message: `Fichier trop lourd (${Math.round(file.size / 1048576)} Mo, maximum ${MAX_MB} Mo).` });
      return;
    }
    // XMLHttpRequest pour afficher la progression de l'envoi (fetch ne la donne pas).
    const xhr = new XMLHttpRequest();
    const body = new FormData();
    body.append("file", file);
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      const pct = Math.round((e.loaded / e.total) * 100);
      setPhase(pct >= 100 ? { kind: "processing" } : { kind: "uploading", pct });
    };
    xhr.onload = () => {
      let data: { error?: string; report?: OptimizeReport; createdZones?: number } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* réponse non JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        setPhase({ kind: "done", createdZones: data.createdZones ?? 0 });
        router.refresh();
      } else {
        setPhase({ kind: "error", message: data.error ?? "L'envoi a échoué. Réessayez." });
      }
    };
    xhr.onerror = () => setPhase({ kind: "error", message: "Connexion interrompue pendant l'envoi. Réessayez." });
    xhr.open("POST", `/api/admin/products/${productId}/model`);
    xhr.send(body);
    setPhase({ kind: "uploading", pct: 0 });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && !busy) send(file);
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed bg-card px-6 py-8 text-center transition-colors",
          over ? "border-chart-blue bg-chart-blue-50" : "border-input",
        )}
      >
        {busy ? <Loader2 className="size-8 animate-spin text-chart-blue" aria-hidden /> : <UploadCloud className="size-8 text-chart-blue" aria-hidden />}
        <div>
          <p className="font-bold">{hasModel ? "Remplacer le modèle 3D" : "Envoyer le modèle 3D"}</p>
          <p className="text-sm text-muted-foreground">Fichier .glb, {MAX_MB} Mo maximum. Glissez-le ici ou choisissez-le.</p>
        </div>
        <Button type="button" onClick={() => inputRef.current?.click()} disabled={busy}>
          Choisir un fichier .glb
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".glb,model/gltf-binary"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) send(f);
          }}
        />
        {phase.kind === "uploading" ? (
          <div className="w-full max-w-xs" role="status">
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-chart-blue transition-[width]" style={{ width: `${phase.pct}%` }} />
            </div>
            <p className="tabular mt-1 text-xs text-muted-foreground">Envoi… {phase.pct} %</p>
          </div>
        ) : null}
        {phase.kind === "processing" ? (
          <p className="text-sm font-medium text-chart-blue" role="status">
            Optimisation du modèle (compression, textures, vérifications)…
          </p>
        ) : null}
      </div>

      {phase.kind === "error" ? (
        <p role="alert" className="flex items-start gap-2 rounded-md bg-chart-red/10 px-3 py-2 text-sm font-medium text-chart-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {phase.message}
        </p>
      ) : null}
      {phase.kind === "done" ? (
        <p role="status" className="flex items-start gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Modèle enregistré et optimisé.
          {phase.createdZones > 0 ? ` ${phase.createdZones} zone(s) d'impression créée(s) automatiquement : vérifiez leurs dimensions dans l'onglet Zones.` : ""}
        </p>
      ) : null}
    </div>
  );
}

const fr = new Intl.NumberFormat("fr-FR");

export function ModelReport({ report }: { report: OptimizeReport }) {
  const gain = Math.round((1 - report.after.bytes / report.before.bytes) * 100);
  const rows: [string, string, string][] = [
    ["Poids", `${fr.format(Math.round(report.before.bytes / 1024))} Ko`, `${fr.format(Math.round(report.after.bytes / 1024))} Ko`],
    ["Triangles", fr.format(report.before.triangles), fr.format(report.after.triangles)],
    ["Textures", String(report.before.textures.length), report.after.textures.map((t) => `${t.width}×${t.height}`).join(", ") || "aucune"],
  ];
  const size = report.after.bounds.max.map((v, i) => ((v - (report.after.bounds.min[i] ?? 0)) * 100).toFixed(1).replace(".", ","));

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-semibold" />
              <th className="px-4 py-2 font-semibold">Fichier envoyé</th>
              <th className="px-4 py-2 font-semibold">Version publiée</th>
            </tr>
          </thead>
          <tbody className="tabular divide-y">
            {rows.map(([label, before, after]) => (
              <tr key={label}>
                <th scope="row" className="px-4 py-2 text-left font-semibold">
                  {label}
                </th>
                <td className="px-4 py-2 text-muted-foreground">{before}</td>
                <td className="px-4 py-2 font-semibold">{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="tabular border-t bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
          {gain > 0 ? `${gain} % plus léger` : "Déjà optimisé"} · dimensions {size.join(" × ")} cm · traité en {report.durationMs} ms
          {report.simplified ? " · géométrie simplifiée" : ""}
        </p>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-bold">Zones imprimables trouvées dans le fichier</h3>
        {report.after.printZones.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucun mesh nommé <code className="rounded bg-muted px-1">print_zone_…</code>. Renommez dans Blender les surfaces à imprimer (ex.{" "}
            <code className="rounded bg-muted px-1">print_zone_front</code>) et renvoyez le fichier.
          </p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {report.after.printZones.map((z) => (
              <li key={z.meshName} className="flex items-center justify-between gap-3 px-4 py-2">
                <code className="text-xs">{z.meshName}</code>
                <span className="tabular text-muted-foreground">
                  {z.printMm ? `≈ ${Math.round(z.printMm[0])} × ${Math.round(z.printMm[1])} mm` : "—"} · UV {z.uvInUnitRange ? "correctes" : "à corriger"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {report.alerts.length > 0 ? (
        <ul className="space-y-2">
          {report.alerts.map((a) => (
            <li
              key={a.code + a.message}
              className={cn(
                "flex items-start gap-2 rounded-md px-3 py-2 text-sm",
                a.level === "error" && "bg-chart-red/10 text-chart-red-700",
                a.level === "warning" && "bg-chart-yellow-100 text-amber-900",
                a.level === "info" && "bg-chart-blue-50 text-chart-blue",
              )}
            >
              {a.level === "info" ? <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
              {a.message}
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-sm font-medium text-emerald-700">
          <CircleCheck className="size-4" aria-hidden /> Aucune alerte : le modèle respecte les conventions et les budgets.
        </p>
      )}
    </div>
  );
}
