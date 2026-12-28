"use client";

import { useActionState } from "react";
import { addCompetitor, type AddCompetitorFormState } from "@/app/dashboard/competitors/actions";

const initialState: AddCompetitorFormState = { error: null };

export function AddCompetitorForm() {
  const [state, formAction, isPending] = useActionState(addCompetitor, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-2 sm:flex-row sm:items-start">
      <div className="flex-1">
        <input
          name="input"
          placeholder="@channelhandle or https://youtube.com/@channelhandle"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        {state.error && <p className="mt-1 text-xs text-red-600">{state.error}</p>}
      </div>
      <button
        type="submit"
        disabled={isPending}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {isPending ? "Adding..." : "Add competitor"}
      </button>
    </form>
  );
}
