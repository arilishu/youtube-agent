/**
 * Shared Slack incoming-webhook delivery used by the pipeline routes
 * (weekly report + immediate alerts). Never throws — delivery failure is
 * always a warning for the caller, never a pipeline-crashing error.
 */
export type SlackDeliveryResult = { ok: true } | { ok: false; detail: string };

export async function sendSlackMessage(
  webhookUrl: string,
  blocks: unknown[],
): Promise<SlackDeliveryResult> {
  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ blocks }),
    });
    if (!response.ok) {
      return { ok: false, detail: `status ${response.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

/** Convenience wrapper for a single mrkdwn section (used by alert pings). */
export async function sendSlackText(
  webhookUrl: string,
  text: string,
): Promise<SlackDeliveryResult> {
  return sendSlackMessage(webhookUrl, [
    { type: "section", text: { type: "mrkdwn", text } },
  ]);
}
