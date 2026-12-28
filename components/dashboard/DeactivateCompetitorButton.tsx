"use client";

import { useTransition } from "react";
import { deactivateCompetitor } from "@/app/dashboard/competitors/actions";

export function DeactivateCompetitorButton({ competitorId }: { competitorId: string }) {
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => startTransition(() => deactivateCompetitor(competitorId))}
      className="text-xs font-medium text-slate-400 hover:text-red-600 disabled:opacity-50"
    >
      {isPending ? "Deactivating..." : "Deactivate"}
    </button>
  );
}
