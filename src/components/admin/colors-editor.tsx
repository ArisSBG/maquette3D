"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addColor, deleteColor, setDefaultColor, type ActionState } from "@/server/actions/products";
import { Field } from "./field";

export function ColorsEditor({ productId, colors }: { productId: string; colors: { id: string; name: string; hex: string; isDefault: boolean; inUse: boolean }[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(addColor.bind(null, productId), {});
  const [hex, setHex] = useState("#FFFFFF");
  const [busy, start] = useTransition();
  const router = useRouter();
  // Les Server Actions mettent à jour la base ; on recharge les données de la page affichée.
  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state, router]);

  return (
    <div className="space-y-5">
      <ul className="divide-y rounded-xl border bg-card">
        {colors.length === 0 ? <li className="px-4 py-4 text-sm text-muted-foreground">Aucune couleur. Ajoutez au moins la couleur de base du support.</li> : null}
        {colors.map((c) => (
          <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className="size-8 shrink-0 rounded-full border border-black/15" style={{ backgroundColor: c.hex }} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{c.name}</span> <code className="text-xs text-muted-foreground">{c.hex}</code>
            </span>
            {c.isDefault ? (
              <span className="flex items-center gap-1 text-xs font-semibold text-chart-blue">
                <Star className="size-3.5 fill-chart-yellow text-chart-yellow" aria-hidden /> Par défaut
              </span>
            ) : (
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => start(async () => {
                  await setDefaultColor(productId, c.id);
                  router.refresh();
                })}>
                Mettre par défaut
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 text-chart-red hover:bg-chart-red/10 hover:text-chart-red"
              aria-label={`Supprimer ${c.name}`}
              disabled={busy || c.inUse}
              title={c.inUse ? "Utilisée par des maquettes clients" : `Supprimer ${c.name}`}
              onClick={() => start(async () => {
                await deleteColor(productId, c.id);
                router.refresh();
              })}
            >
              <Trash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ul>

      <form action={formAction} className="flex flex-wrap items-end gap-3">
        <Field id="color-name" label="Nom" error={state.fieldErrors?.name}>
          <Input id="color-name" name="name" placeholder="Bleu marine" className="w-48" required />
        </Field>
        <Field id="color-hex" label="Couleur" error={state.fieldErrors?.hex}>
          <div className="flex items-center gap-2">
            <input type="color" aria-label="Choisir la couleur" value={hex} onChange={(e) => setHex(e.target.value.toUpperCase())} className="h-11 w-12 cursor-pointer rounded-md border border-input bg-background p-1" />
            <Input id="color-hex" name="hex" value={hex} onChange={(e) => setHex(e.target.value)} className="tabular w-28 uppercase" />
          </div>
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
          Ajouter la couleur
        </Button>
      </form>
    </div>
  );
}
