"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { MOCKUP_STATUS_LABELS, type MockupStatus } from "@/lib/schemas/enums";
import { setMockupStatus } from "@/server/actions/mockups";

export function MockupStatusSelect({ mockupId, status }: { mockupId: string; status: MockupStatus }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="mockup-status" className="text-sm font-medium">
        Statut
      </label>
      <select
        id="mockup-status"
        defaultValue={status}
        disabled={pending}
        onChange={(e) =>
          start(async () => {
            const res = await setMockupStatus(mockupId, e.target.value);
            setError(res.error ?? null);
            if (res.ok) router.refresh();
          })
        }
        className="h-10 rounded-lg border border-input bg-white px-3 text-sm font-medium"
      >
        {(Object.keys(MOCKUP_STATUS_LABELS) as MockupStatus[]).map((s) => (
          <option key={s} value={s}>
            {MOCKUP_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      {pending ? <Loader2 className="size-4 animate-spin text-brand" aria-label="Enregistrement" /> : null}
      {error ? (
        <span role="alert" className="text-sm text-danger-700">
          {error}
        </span>
      ) : null}
    </div>
  );
}
