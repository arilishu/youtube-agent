"use client";

import { useActionState } from "react";
import { saveTenantConfig, type SettingsFormState } from "@/app/dashboard/settings/actions";

const initialState: SettingsFormState = { error: null, success: false };

export function TenantSettingsForm({
  targetKeywords,
  subreddits,
  facebookGroups,
  slackWebhookUrl,
  hasNotionToken,
  notionDatabaseId,
}: {
  targetKeywords: string[];
  subreddits: string[];
  facebookGroups: string[];
  slackWebhookUrl: string;
  hasNotionToken: boolean;
  notionDatabaseId: string;
}) {
  const [state, formAction, isPending] = useActionState(saveTenantConfig, initialState);

  return (
    <form action={formAction} className="space-y-6 rounded-lg border border-slate-200 bg-white p-6">
      <div>
        <label className="block text-sm font-medium text-slate-700">Target keywords</label>
        <p className="text-xs text-slate-400">One per line or comma-separated.</p>
        <textarea
          name="targetKeywords"
          defaultValue={targetKeywords.join("\n")}
          rows={4}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700">Subreddits</label>
        <textarea
          name="subreddits"
          defaultValue={subreddits.join("\n")}
          rows={3}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700">Facebook groups</label>
        <textarea
          name="facebookGroups"
          defaultValue={facebookGroups.join("\n")}
          rows={3}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700">Slack webhook URL</label>
        <input
          name="slackWebhookUrl"
          defaultValue={slackWebhookUrl}
          placeholder="https://hooks.slack.com/services/..."
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium text-slate-700">Notion token</label>
          <input
            name="notionToken"
            type="password"
            placeholder={hasNotionToken ? "•••••••••••••• (saved — leave blank to keep)" : "secret_..."}
            autoComplete="off"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
          <p className="mt-1 text-xs text-slate-400">
            {hasNotionToken
              ? "A token is already saved. Leave blank to keep it, or enter a new one to replace it."
              : "Enter your Notion integration token."}
          </p>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">Notion database ID</label>
          <input
            name="notionDatabaseId"
            defaultValue={notionDatabaseId}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.success && <p className="text-sm text-green-600">Settings saved.</p>}

      <button
        type="submit"
        disabled={isPending}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {isPending ? "Saving..." : "Save settings"}
      </button>
    </form>
  );
}
