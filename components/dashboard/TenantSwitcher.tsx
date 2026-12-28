"use client";

import { useTransition } from "react";
import { switchTenant } from "@/app/dashboard/settings/actions";

export function TenantSwitcher({
  tenants,
  activeTenantId,
}: {
  tenants: { id: string; name: string }[];
  activeTenantId: string;
}) {
  const [isPending, startTransition] = useTransition();

  if (tenants.length <= 1) {
    return null;
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6">
      <label className="block text-sm font-medium text-slate-700">Active workspace</label>
      <p className="text-xs text-slate-400">
        You belong to multiple workspaces. Switch which one you&apos;re viewing.
      </p>
      <select
        value={activeTenantId}
        disabled={isPending}
        onChange={(e) => startTransition(() => switchTenant(e.target.value))}
        className="mt-2 w-full max-w-xs rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none disabled:opacity-50"
      >
        {tenants.map((tenant) => (
          <option key={tenant.id} value={tenant.id}>
            {tenant.name}
          </option>
        ))}
      </select>
    </div>
  );
}
