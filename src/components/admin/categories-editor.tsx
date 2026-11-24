"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, EyeOff, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { slugify } from "@/lib/schemas/product";
import { createCategory, deleteCategory, moveCategory, updateCategory } from "@/server/actions/categories";
import type { ActionState } from "@/server/actions/products";
import { Field } from "./field";

export interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  active: boolean;
  products: number;
  published: number;
}

export function CategoriesEditor({ categories }: { categories: CategoryRow[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<ActionState>) =>
    start(async () => {
      const r = await fn();
      setError(r.error ?? null);
      router.refresh();
    });

  return (
    <div className="space-y-6">
      <NewCategoryForm />

      {error ? (
        <p className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm font-medium text-danger-700" role="alert">
          {error}
        </p>
      ) : null}

      {categories.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center">
          <p className="font-semibold">Aucune catégorie.</p>
          <p className="mt-1 text-sm text-muted-foreground">Créez-en une (Textile, Objets, Imprimés…) pour y ranger vos produits.</p>
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {categories.map((c, i) =>
            editing === c.id ? (
              <li key={c.id} className="bg-brand-50/40 px-4 py-4">
                <EditCategoryForm category={c} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="flex flex-col">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    disabled={busy || i === 0}
                    aria-label={`Monter ${c.name}`}
                    onClick={() => run(() => moveCategory(c.id, "up"))}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    disabled={busy || i === categories.length - 1}
                    aria-label={`Descendre ${c.name}`}
                    onClick={() => run(() => moveCategory(c.id, "down"))}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{c.name}</span>
                    {!c.active ? (
                      <Badge variant="muted">
                        <EyeOff className="size-3" aria-hidden /> Masquée
                      </Badge>
                    ) : null}
                  </p>
                  {c.description ? <p className="truncate text-sm text-muted-foreground">{c.description}</p> : null}
                  <p className="text-xs text-muted-foreground">
                    <Link href={`/admin/produits?categorie=${c.slug}`} className="hover:text-brand hover:underline">
                      {c.products} produit{c.products > 1 ? "s" : ""}
                    </Link>
                    {c.products > 0 ? ` dont ${c.published} publié${c.published > 1 ? "s" : ""}` : ""}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(c.id)} disabled={busy}>
                  <Pencil aria-hidden /> Modifier
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 text-danger hover:bg-danger/10 hover:text-danger"
                  disabled={busy || c.products > 0}
                  aria-label={`Supprimer ${c.name}`}
                  title={c.products > 0 ? "Déplacez d'abord ses produits dans une autre catégorie" : `Supprimer ${c.name}`}
                  onClick={() => {
                    if (confirm(`Supprimer la catégorie « ${c.name} » ?`)) run(() => deleteCategory(c.id));
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function NewCategoryForm() {
  const [name, setName] = useState("");
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await createCategory(prev, fd);
    if (r.ok) {
      setName("");
      router.refresh();
    }
    return r;
  }, {});
  const err = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
      <Field id="new-cat-name" label="Nouvelle catégorie" error={err.name ?? err.slug} hint={name ? `Adresse : ${slugify(name) || "…"}` : "Ex. Textile, Objets publicitaires, Emballages"} className="min-w-64 flex-1">
        <Input id="new-cat-name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de la catégorie" required />
      </Field>
      <Field id="new-cat-desc" label="Description (facultatif)" className="min-w-64 flex-1">
        <Input id="new-cat-desc" name="description" placeholder="Courte phrase affichée au client" />
      </Field>
      <Button type="submit" disabled={pending || name.trim().length < 2} className="mb-[22px]">
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
        Créer la catégorie
      </Button>
    </form>
  );
}

function EditCategoryForm({ category, onDone }: { category: CategoryRow; onDone: () => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateCategory.bind(null, category.id), {});
  const router = useRouter();
  useEffect(() => {
    if (state.ok) {
      router.refresh();
      onDone();
    }
  }, [state, router, onDone]);
  const err = state.fieldErrors ?? {};
  const id = (k: string) => `cat-${category.id}-${k}`;

  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <Field id={id("name")} label="Nom" error={err.name}>
        <Input id={id("name")} name="name" defaultValue={category.name} required />
      </Field>
      <Field id={id("slug")} label="Adresse" error={err.slug}>
        <Input id={id("slug")} name="slug" defaultValue={category.slug} required />
      </Field>
      <Field id={id("description")} label="Description" error={err.description} className="sm:col-span-2">
        <Input id={id("description")} name="description" defaultValue={category.description ?? ""} />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="active" defaultChecked={category.active} className="size-4 accent-[var(--color-brand)]" />
        Visible dans le catalogue client
      </label>
      <div className="flex items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending} size="sm">
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />} Enregistrer
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          <X aria-hidden /> Annuler
        </Button>
        {state.error ? <span className="text-sm font-medium text-danger-700">{state.error}</span> : null}
      </div>
    </form>
  );
}
