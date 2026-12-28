import { NextResponse } from "next/server";
import { AiError } from "@/lib/ai";
import { YoutubeQuotaExceededError } from "@/lib/youtube";

/**
 * Shared top-level error mapping for all /api/agent/pipeline/* routes:
 *   - YouTube quota exhaustion -> 429 so n8n can retry tomorrow
 *   - AI generation failure (after retry) -> 502
 *   - anything else -> 500 internal_error
 * Per-item failures inside a route never reach this — they are caught in
 * the route's loops and reported via the `warnings` array instead.
 */
export function handlePipelineError(err: unknown, route: string): NextResponse {
  if (err instanceof YoutubeQuotaExceededError) {
    return NextResponse.json({ error: "youtube_quota_exceeded" }, { status: 429 });
  }
  if (err instanceof AiError) {
    return NextResponse.json({ error: "ai_generation_failed" }, { status: 502 });
  }
  console.error(`pipeline/${route} failed`, err);
  return NextResponse.json({ error: "internal_error" }, { status: 500 });
}
