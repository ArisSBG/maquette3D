"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Photo du produit pour le catalogue client (facultative : sinon une vignette générique). */
export function ProductImageUpload({ productId, url }: { productId: string; url: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const call = async (init: RequestInit) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/products/${productId}/image`, init);
      if (!res.ok) setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "L'envoi a échoué.");
      else router.refresh();
    } catch {
      setError("Connexion interrompue. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Photo du catalogue</p>
      <div className="flex items-center gap-4">
        <div className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-xl border bg-gradient-to-br from-brand-50 to-white">
          {/* eslint-disable-next-line @next/next/no-img-element -- image du bucket public */}
          {url ? <img src={url} alt="Photo du produit" className="size-full object-cover" /> : <ImagePlus className="size-8 text-brand/30" aria-hidden />}
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="bg-white" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ImagePlus aria-hidden />}
              {url ? "Remplacer" : "Ajouter une photo"}
            </Button>
            {url ? (
              <Button type="button" variant="ghost" className="text-danger hover:bg-danger/10 hover:text-danger" disabled={busy} onClick={() => call({ method: "DELETE" })}>
                <Trash2 aria-hidden /> Retirer
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">JPG, PNG ou WebP, carrée de préférence. Affichée dans le catalogue et quand le lien est partagé.</p>
          {error ? (
            <p className="text-xs font-medium text-danger-700" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-label="Photo du produit"
        data-testid="product-image-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const body = new FormData();
          body.append("file", f);
          void call({ method: "POST", body });
        }}
      />
    </div>
  );
}
