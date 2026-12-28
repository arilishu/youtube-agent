"use client";

import { useTransition } from "react";
import { updateBriefStatus } from "@/app/dashboard/briefs/actions";

const STATUS_OPTIONS = ["PENDING", "IN_PRODUCTION", "PUBLISHED", "ARCHIVED"];

export function BriefStatusSelect({
  briefId,
  status,
}: {
  briefId: string;
  status: string;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <select
      value={status}
      disabled={isPending}
      onChange={(e) => {
        const nextStatus = e.target.value;
        startTransition(() => {
          updateBriefStatus(briefId, nextStatus);
        });
      }}
      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50"
    >
      {STATUS_OPTIONS.map((option) => (
        <option key={option} value={option}>
          {option.replaceAll("_", " ")}
        </option>
      ))}
    </select>
  );
}
