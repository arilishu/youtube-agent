"use client";

import { useState, useTransition } from "react";
import { startThumbnailTest, completeThumbnailTest } from "@/app/dashboard/thumbnails/actions";
import type { ThumbnailVariant } from "@/lib/thumbnail-tests";

const STATUS_STYLES: Record<string, string> = {
  BRIEF_SENT: "bg-slate-100 text-slate-500",
  STAGED: "bg-amber-50 text-amber-700",
  AWAITING_APPROVAL: "bg-amber-50 text-amber-700",
  RUNNING: "bg-blue-50 text-blue-700",
  COMPLETE: "bg-green-50 text-green-700",
};

export interface ThumbnailTestView {
  id: string;
  videoTitle: string;
  youtubeVideoId: string;
  status: string;
  variants: ThumbnailVariant[];
  winner: string | null;
  ctrDelta: number | null;
}

function formatCtr(value: number | null | undefined): string {
  return value != null ? `${(value * 100).toFixed(2)}%` : "—";
}

function formatDelta(value: number | null | undefined): string {
  if (value == null) return "—";
  return `${value > 0 ? "+" : ""}${value}pp`;
}

export function ThumbnailTestCard({ test }: { test: ThumbnailTestView }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [selectedWinner, setSelectedWinner] = useState<string>("");

  const handleStart = () => {
    setError(null);
    startTransition(async () => {
      const result = await startThumbnailTest(test.id);
      if (result.error) setError(result.error);
    });
  };

  const handleComplete = () => {
    setError(null);
    startTransition(async () => {
      const result = await completeThumbnailTest(test.id, selectedWinner || undefined);
      if (result.error) setError(result.error);
    });
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">{test.videoTitle}</p>
          <p className="text-xs text-slate-400">{test.youtubeVideoId}</p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            STATUS_STYLES[test.status] ?? "bg-slate-100 text-slate-500"
          }`}
        >
          {test.status.replaceAll("_", " ")}
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {test.variants.map((variant) => (
          <div key={variant.label} className="rounded-md bg-slate-50 p-3 text-sm">
            <p className="font-medium text-slate-900">
              Variant {variant.label}
              {test.winner === variant.label && (
                <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700">
                  Winner
                </span>
              )}
            </p>
            <p className="mt-1 text-slate-600">{variant.description}</p>
            <dl className="mt-2 grid grid-cols-2 gap-1 text-xs text-slate-500">
              <div>
                <dt>Start CTR</dt>
                <dd className="font-medium text-slate-700">{formatCtr(variant.ctrSnapshot)}</dd>
              </div>
              <div>
                <dt>End CTR</dt>
                <dd className="font-medium text-slate-700">{formatCtr(variant.endCtrSnapshot)}</dd>
              </div>
              <div className="col-span-2">
                <dt>CTR delta</dt>
                <dd
                  className={`font-medium ${
                    variant.ctrDeltaPct != null && variant.ctrDeltaPct < 0
                      ? "text-red-600"
                      : "text-green-600"
                  }`}
                >
                  {formatDelta(variant.ctrDeltaPct)}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </div>

      {test.status === "STAGED" && (
        <div className="mt-4">
          <button
            type="button"
            disabled={isPending}
            onClick={handleStart}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {isPending ? "Starting..." : "Start test"}
          </button>
          <p className="mt-2 text-xs text-slate-400">
            Marks the test running and records today&apos;s CTR as the baseline. Swap the video&apos;s
            thumbnail in YouTube Studio yourself — this tool never does it for you.
          </p>
        </div>
      )}

      {test.status === "RUNNING" && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <select
            value={selectedWinner}
            onChange={(e) => setSelectedWinner(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">Auto-suggest winner (highest CTR delta)</option>
            {test.variants.map((variant) => (
              <option key={variant.label} value={variant.label}>
                Pick variant {variant.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={isPending}
            onClick={handleComplete}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {isPending ? "Completing..." : "Complete test"}
          </button>
        </div>
      )}

      {test.status === "COMPLETE" && (
        <p className="mt-4 text-sm text-slate-600">
          Winner: <span className="font-semibold text-slate-900">{test.winner ?? "—"}</span>
          {test.ctrDelta != null && (
            <span className="ml-2 text-slate-400">({formatDelta(test.ctrDelta)} CTR)</span>
          )}
        </p>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
