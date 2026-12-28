"use client";

import { useActionState, useState } from "react";
import {
  createThumbnailTest,
  type CreateThumbnailTestState,
} from "@/app/dashboard/thumbnails/actions";

const initialState: CreateThumbnailTestState = { error: null };
const MANUAL_OPTION = "__manual__";

interface RecentVideoOption {
  videoId: string;
  title: string;
}

export function CreateThumbnailTestForm({ videos }: { videos: RecentVideoOption[] }) {
  const [state, formAction, isPending] = useActionState(createThumbnailTest, initialState);
  const [selectedVideoId, setSelectedVideoId] = useState<string>(
    videos.length > 0 ? videos[0]!.videoId : MANUAL_OPTION,
  );

  const isManual = selectedVideoId === MANUAL_OPTION || videos.length === 0;
  const selectedVideo = videos.find((video) => video.videoId === selectedVideoId);

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label className="block text-xs font-medium text-slate-500">Video</label>
        {videos.length > 0 && (
          <select
            value={selectedVideoId}
            onChange={(e) => setSelectedVideoId(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            {videos.map((video) => (
              <option key={video.videoId} value={video.videoId}>
                {video.title}
              </option>
            ))}
            <option value={MANUAL_OPTION}>Enter a video ID manually…</option>
          </select>
        )}

        {isManual ? (
          <div className="mt-2 space-y-2">
            <input
              name="videoId"
              placeholder="YouTube video ID"
              required
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              name="videoTitle"
              placeholder="Video title"
              required
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        ) : (
          <>
            <input type="hidden" name="videoId" value={selectedVideoId} />
            <input type="hidden" name="videoTitle" value={selectedVideo?.title ?? ""} />
          </>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-medium text-slate-500">Variant A description</label>
          <textarea
            name="variantADescription"
            required
            rows={2}
            placeholder="e.g. Close-up face, red arrow, bold text"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500">Variant B description</label>
          <textarea
            name="variantBDescription"
            required
            rows={2}
            placeholder="e.g. Wide shot, no text, minimal"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {isPending ? "Creating..." : "Create test"}
      </button>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
