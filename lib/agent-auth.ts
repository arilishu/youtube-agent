import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";

const AGENT_KEY_HEADER = "x-agent-key";

/**
 * Constant-time string comparison to avoid leaking key length/content via
 * response-time differences.
 */
function safeCompare(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) {
    // Still run a comparison of equal-length buffers so the failure path
    // takes a similar amount of time regardless of length mismatches.
    timingSafeEqual(bufferA, bufferA);
    return false;
  }
  return timingSafeEqual(bufferA, bufferB);
}

/**
 * Validates the shared-secret `X-Agent-Key` header used by the n8n-facing
 * `/api/agent/*` routes. Returns a 401 NextResponse when the header is
 * missing or doesn't match `AGENT_API_KEY`, or `null` when the request is
 * authorized.
 */
export function requireAgentKey(request: NextRequest): NextResponse | null {
  const expectedKey = process.env.AGENT_API_KEY;
  const providedKey = request.headers.get(AGENT_KEY_HEADER);

  if (!expectedKey) {
    return NextResponse.json(
      { error: "AGENT_API_KEY is not configured on the server." },
      { status: 500 },
    );
  }

  if (!providedKey || !safeCompare(providedKey, expectedKey)) {
    return NextResponse.json(
      { error: "Unauthorized: missing or invalid X-Agent-Key header." },
      { status: 401 },
    );
  }

  return null;
}
