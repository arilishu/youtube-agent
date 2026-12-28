/**
 * Vercel AI Gateway wrapper used by the weekly intelligence pipeline to get
 * structured JSON out of an LLM (comment categorization, content briefs,
 * idea feed items).
 */

const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
// Default to Haiku: available on the AI Gateway free tier. Set AI_MODEL to a
// stronger model (e.g. anthropic/claude-sonnet-4.5) once the account has credits.
const MODEL = process.env.AI_MODEL ?? "anthropic/claude-haiku-4.5";
const RETRY_DELAY_MS = 2000;

export class AiError extends Error {}

/**
 * Internal marker for failures worth retrying once: network errors, 5xx
 * responses, and 429 rate limits. Deterministic failures (4xx auth or
 * validation errors, unparseable JSON output) throw AiError directly and
 * are NOT retried — a second identical request would fail the same way.
 */
class RetryableAiError extends Error {}

interface ChatCompletionResponse {
  choices?: { message?: { content?: string } }[];
}

/**
 * Strips markdown code fences (```json ... ```) from a raw string, used as
 * a one-shot repair attempt when the first JSON.parse fails.
 */
function stripCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
}

function parseJsonWithRepair<T>(raw: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Repair step: strip markdown fences and retry parsing once. If this
    // also throws, the output is treated as a deterministic failure (no
    // HTTP retry) — the model already ignored an explicit JSON-only
    // instruction, so an identical retry is unlikely to fix it.
    try {
      return JSON.parse(stripCodeFences(raw)) as T;
    } catch {
      throw new AiError("AI Gateway returned unparseable JSON even after fence-stripping repair");
    }
  }
}

async function requestChatJSON<T>(
  system: string,
  user: string,
  schemaDescription: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.AI_GATEWAY_API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        {
          role: "system",
          content: `${system}\n\nYou MUST respond with ONLY valid JSON matching this shape, no prose, no markdown fences:\n${schemaDescription}`,
        },
        { role: "user", content: user },
      ],
        // Note: response_format is deliberately NOT sent — the gateway rejects
        // it for Anthropic models ("Invalid input", param: response_format).
        // The JSON-only system instruction + fence-stripping repair suffice.
      }),
    });
  } catch (err) {
    // Network-level failure (DNS, connection reset, ...) — transient.
    throw new RetryableAiError(
      `AI Gateway request failed to send: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => response.statusText);
    const message = `AI Gateway request failed (${response.status}): ${bodyText}`;
    if (response.status >= 500 || response.status === 429) {
      throw new RetryableAiError(message);
    }
    // 4xx (bad auth, invalid request, ...) is deterministic — retrying the
    // exact same request cannot succeed.
    throw new AiError(message);
  }

  const data = (await response.json().catch(() => null)) as ChatCompletionResponse | null;
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.length === 0) {
    throw new AiError("AI Gateway response missing message content");
  }

  return parseJsonWithRepair<T>(content);
}

/**
 * Requests a JSON completion from the AI Gateway.
 *
 * Retry policy: exactly one retry (after a short delay), and ONLY for
 * transient failures — network errors, 5xx responses, and 429 rate limits.
 * Deterministic failures (4xx, unparseable model output) throw `AiError`
 * immediately without a retry. After a failed retry the error is also
 * surfaced as `AiError`, which pipeline routes map to a 502 response.
 */
export async function chatJSON<T = unknown>(
  system: string,
  user: string,
  schemaDescription: string,
): Promise<T> {
  try {
    return await requestChatJSON<T>(system, user, schemaDescription);
  } catch (err) {
    if (!(err instanceof RetryableAiError)) {
      const aiErr =
        err instanceof AiError
          ? err
          : new AiError(err instanceof Error ? err.message : String(err));
      console.error(`[ai] ${aiErr.message}`);
      throw aiErr;
    }

    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));

    try {
      return await requestChatJSON<T>(system, user, schemaDescription);
    } catch (retryErr) {
      const aiErr = new AiError(
        `AI Gateway request failed after retry: ${
          retryErr instanceof Error ? retryErr.message : String(retryErr)
        }`,
      );
      console.error(`[ai] ${aiErr.message}`);
      throw aiErr;
    }
  }
}
