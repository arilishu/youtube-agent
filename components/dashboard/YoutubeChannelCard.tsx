"use client";

import { useActionState, useTransition } from "react";
import {
  connectYoutubeChannel,
  disconnectYoutubeChannel,
  type ConnectYoutubeState,
} from "@/app/dashboard/settings/actions";

const initialState: ConnectYoutubeState = { error: null };

export function YoutubeChannelCard({
  channelTitle,
  connectedAt,
}: {
  channelTitle: string | null;
  connectedAt: string | null;
}) {
  const [state, formAction, isConnecting] = useActionState(connectYoutubeChannel, initialState);
  const [isDisconnecting, startDisconnect] = useTransition();

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-sm font-medium text-slate-700">YouTube channel</h2>
      <p className="mt-1 text-xs text-slate-400">
        Connect your own channel so YouTube Agent can analyze audience retention and thumbnail CTR.
      </p>

      {channelTitle ? (
        <div className="mt-4 flex items-center justify-between rounded-md bg-slate-50 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">{channelTitle}</p>
            {connectedAt && (
              <p className="text-xs text-slate-500">
                Connected{" "}
                {new Date(connectedAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={isDisconnecting}
            onClick={() => startDisconnect(() => disconnectYoutubeChannel())}
            className="text-xs font-medium text-slate-400 hover:text-red-600 disabled:opacity-50"
          >
            {isDisconnecting ? "Disconnecting..." : "Disconnect"}
          </button>
        </div>
      ) : (
        <form action={formAction} className="mt-4">
          <button
            type="submit"
            disabled={isConnecting}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {isConnecting ? "Connecting..." : "Connect my channel"}
          </button>
          {state.error && <p className="mt-2 text-sm text-red-600">{state.error}</p>}
        </form>
      )}
    </div>
  );
}
