"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PrintZoneMesh } from "@/lib/assets/report";
import type { PrintZoneInput } from "@/lib/schemas/product";
import { deleteZone, saveZone } from "@/server/actions/products";
import { Field } from "./field";

export interface ZoneRow extends PrintZoneInput {
  id: string;
  needsReview: boolean;
}

/**
 * Zones d'impression d'un produit : chaque zone relie un mesh du modèle à un format réel en mm.
 * Le configurateur client affiche ce format comme gabarit et plaque le visuel sur le mesh.
 */
export function ZonesEditor({ productId, zones, meshes }: { productId: string; zones: ZoneRow[]; meshes: { all: string[]; printZones: PrintZoneMesh[] } }) {
  const used = new Set(zones.map((z) => z.meshName));
  const available = meshes.printZones.filter((m) => !used.has(m.meshName) && m.uvInUnitRange);
  const [adding, setAdding] = useState(false);

  return (
    <div className="space-y-4">
      {zones.length === 0 && !adding ? (
        <p className="rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
          Aucune zone. Ajoutez-en une à partir d&apos;un mesh <code className="rounded bg-muted px-1">print_zone_…</code> du modèle.
        </p>
      ) : null}

      {zones.map((z) => (
        <ZoneForm key={z.id} productId={productId} zone={z} meshes={meshes} />
      ))}

      {adding ? (
        <ZoneForm
          productId={productId}
          meshes={meshes}
          zone={{
            slug: available[0]?.slug ?? "",
            name: "",
            meshName: available[0]?.meshName ?? "",
            method: "UV",
            widthMm: Math.round(available[0]?.printMm?.[0] ?? 100),
            heightMm: Math.round(available[0]?.printMm?.[1] ?? 100),
            targetDpi: 300,
            bleedMm: 0,
            safeMarginMm: 0,
            surcharge: 0,
          }}
          onDone={() => setAdding(false)}
        />
      ) : (
        <Button type="button" variant="outline" onClick={() => setAdding(true)} disabled={meshes.all.length === 0}>
          <Plus aria-hidden /> Ajouter une zone
        </Button>
      )}
    </div>
  );
}

function ZoneForm({
  productId,
  zone,
  meshes,
  onDone,
}: {
  productId: string;
  zone: Partial<ZoneRow> & PrintZoneInput;
  meshes: { all: string[]; printZones: PrintZoneMesh[] };
  onDone?: () => void;
}) {
  const [values, setValues] = useState(zone);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof PrintZoneInput>(k: K, v: PrintZoneInput[K]) => {
    setSaved(false);
    setValues((s) => ({ ...s, [k]: v }));
  };

  const meshInfo = meshes.printZones.find((m) => m.meshName === values.meshName);
  const ratioMesh = meshInfo?.printMm ? meshInfo.printMm[0] / meshInfo.printMm[1] : null;
  const ratioZone = values.widthMm / values.heightMm;
  const ratioOff = ratioMesh && Math.abs(ratioZone / ratioMesh - 1) > 0.03;
  const idp = zone.id ?? "new";

  const submit = () =>
    start(async () => {
      setMessage(null);
      const res = await saveZone(productId, { ...values, id: zone.id });
      setErrors(res.fieldErrors ?? {});
      if (res.ok) {
        setSaved(true);
        onDone?.();
        router.refresh();
      } else setMessage(res.error ?? null);
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="rounded-xl border bg-card p-4"
      aria-label={`Zone ${values.name || "nouvelle"}`}
    >
      {zone.needsReview ? (
        <p className="mb-3 flex items-center gap-2 rounded-md bg-chart-yellow-100 px-3 py-2 text-sm text-amber-900">
          <TriangleAlert className="size-4 shrink-0" aria-hidden /> Zone créée automatiquement : vérifiez le nom et les dimensions, puis enregistrez.
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field id={`${idp}-name`} label="Nom affiché au client" error={errors.name}>
          <Input id={`${idp}-name`} value={values.name} onChange={(e) => set("name", e.target.value)} placeholder="Devant" />
        </Field>
        <Field id={`${idp}-slug`} label="Code" error={errors.slug} hint="Ex. front, recto">
          <Input id={`${idp}-slug`} value={values.slug} onChange={(e) => set("slug", e.target.value)} />
        </Field>
        <Field id={`${idp}-mesh`} label="Surface du modèle" error={errors.meshName}>
          <select
            id={`${idp}-mesh`}
            value={values.meshName}
            onChange={(e) => {
              const m = meshes.printZones.find((x) => x.meshName === e.target.value);
              setSaved(false);
              setValues((s) => ({
                ...s,
                meshName: e.target.value,
                ...(m?.printMm && !zone.id ? { widthMm: Math.round(m.printMm[0]), heightMm: Math.round(m.printMm[1]), slug: s.slug || m.slug } : {}),
              }));
            }}
            className="h-11 w-full rounded-md border border-input bg-background px-2 text-base md:text-sm"
          >
            <option value="" disabled>
              Choisir…
            </option>
            {meshes.all.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${idp}-surcharge`} label="Supplément / pièce (FCFA)" error={errors.surcharge}>
          <Input id={`${idp}-surcharge`} type="number" min={0} step={1} className="tabular" value={values.surcharge} onChange={(e) => set("surcharge", Number(e.target.value))} />
        </Field>
        <Field id={`${idp}-w`} label="Largeur imprimée (mm)" error={errors.widthMm}>
          <Input id={`${idp}-w`} type="number" min={1} step={0.5} className="tabular" value={values.widthMm} onChange={(e) => set("widthMm", Number(e.target.value))} />
        </Field>
        <Field id={`${idp}-h`} label="Hauteur imprimée (mm)" error={errors.heightMm}>
          <Input id={`${idp}-h`} type="number" min={1} step={0.5} className="tabular" value={values.heightMm} onChange={(e) => set("heightMm", Number(e.target.value))} />
        </Field>
        <Field id={`${idp}-bleed`} label="Fond perdu (mm)" error={errors.bleedMm}>
          <Input id={`${idp}-bleed`} type="number" min={0} step={0.5} className="tabular" value={values.bleedMm} onChange={(e) => set("bleedMm", Number(e.target.value))} />
        </Field>
        <Field id={`${idp}-safe`} label="Marge de sécurité (mm)" error={errors.safeMarginMm}>
          <Input id={`${idp}-safe`} type="number" min={0} step={0.5} className="tabular" value={values.safeMarginMm} onChange={(e) => set("safeMarginMm", Number(e.target.value))} />
        </Field>
      </div>

      {meshInfo?.printMm ? (
        <p className={ratioOff ? "mt-3 text-sm text-amber-800" : "tabular mt-3 text-xs text-muted-foreground"}>
          {ratioOff ? (
            <>
              <TriangleAlert className="mr-1 inline size-4" aria-hidden />
              Les proportions saisies ne correspondent pas à la surface du modèle (≈ {Math.round(meshInfo.printMm[0])} × {Math.round(meshInfo.printMm[1])} mm) : le visuel
              sera étiré sur le produit.
            </>
          ) : (
            <>Taille mesurée sur le modèle : ≈ {Math.round(meshInfo.printMm[0])} × {Math.round(meshInfo.printMm[1])} mm.</>
          )}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {zone.id ? "Enregistrer la zone" : "Ajouter la zone"}
        </Button>
        {onDone ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            Annuler
          </Button>
        ) : null}
        {zone.id ? (
          <Button
            type="button"
            variant="ghost"
            className="ml-auto text-chart-red hover:bg-chart-red/10 hover:text-chart-red"
            disabled={pending}
            onClick={() => {
              if (window.confirm(`Supprimer la zone « ${values.name} » ? Les maquettes existantes ne pourront plus l'afficher.`)) start(async () => {
                  await deleteZone(productId, zone.id!);
                  router.refresh();
                });
            }}
          >
            <Trash2 aria-hidden /> Supprimer
          </Button>
        ) : null}
        {saved ? (
          <span className="flex items-center gap-1 text-sm font-medium text-emerald-700" role="status">
            <Check className="size-4" aria-hidden /> Enregistrée
          </span>
        ) : null}
        {message ? (
          <span className="text-sm font-medium text-chart-red-700" role="alert">
            {message}
          </span>
        ) : null}
      </div>
    </form>
  );
}
