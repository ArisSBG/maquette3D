"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setProductStatus } from "@/server/actions/products";

export function ProductStatusButton({ productId, status, blockers }: { productId: string; status: "DRAFT" | "PUBLISHED" | "ARCHIVED"; blockers: string[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const published = status === "PUBLISHED";

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant={published ? "outline" : "cta"}
        disabled={pending || (!published && blockers.length > 0)}
        title={!published && blockers.length > 0 ? blockers.join("\n") : undefined}
        onClick={() =>
          start(async () => {
            const res = await setProductStatus(productId, published ? "DRAFT" : "PUBLISHED");
            setError(res.error ?? null);
            if (res.ok) router.refresh();
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : published ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        {published ? "Retirer du catalogue" : "Publier dans le catalogue"}
      </Button>
      {error ? (
        <p role="alert" className="max-w-xs text-right text-xs font-medium text-chart-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
