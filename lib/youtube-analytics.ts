/**
 * YouTube Analytics API v2 client (fetch-based, no SDK), authorized with a
 * user's Google OAuth Bearer token (see lib/google-oauth.ts) — unlike
 * lib/youtube.ts (the YouTube Data API, mostly API-key authorized), the
 * Analytics API only exposes per-channel watch-time/retention data to the
 * channel owner's own OAuth token, so there is no API-key path here.
 *
 * Quota for this API is separate from, and far more generous than, the Data
 * API's — no special budgeting logic is needed (unlike lib/youtube.ts).
 */

const REPORTS_URL = "https://youtubeanalytics.googleapis.com/v2/reports";

/**
 * Thrown when the token's Google account never granted (or has since lost)
 * YouTube Analytics access — a 403 with reason
 * `insufficientPermissions`/`insufficientScopes`. Callers (the retention
 * pipeline) should treat this as "stop the whole run", not a per-video
 * warning — once the token lacks scope, every remaining call will too.
 */
export class YoutubeAnalyticsInsufficientScopeError extends Error {}

class YoutubeAnalyticsApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

interface AnalyticsErrorBody {
  error?: {
    code?: number;
    message?: string;
    errors?: { reason?: string; message?: string }[];
  };
}

interface AnalyticsReportResponse {
  columnHeaders?: { name: string }[];
  rows?: (string | number)[][];
}

function toDateParam(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function analyticsFetch(url: string, accessToken: string): Promise<AnalyticsReportResponse> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as AnalyticsErrorBody | null;
    const reason = body?.error?.errors?.[0]?.reason;
    const message = body?.error?.message ?? response.statusText;

    if (response.status === 403 && (reason === "insufficientPermissions" || reason === "insufficientScopes")) {
      throw new YoutubeAnalyticsInsufficientScopeError(
        message ?? "Google account has not granted YouTube Analytics access",
      );
    }

    throw new YoutubeAnalyticsApiError(
      `YouTube Analytics API request failed (${response.status}): ${message}`,
      response.status,
    );
  }
  return response.json() as Promise<AnalyticsReportResponse>;
}

/** Zips `columnHeaders` + `rows` into an array of plain row objects keyed by column name. */
function rowsToObjects(data: AnalyticsReportResponse): Record<string, string | number>[] {
  const headers = data.columnHeaders?.map((header) => header.name) ?? [];
  return (data.rows ?? []).map((row) => {
    const obj: Record<string, string | number> = {};
    headers.forEach((name, index) => {
      obj[name] = row[index] ?? 0;
    });
    return obj;
  });
}

export interface RetentionCurvePoint {
  elapsedVideoTimeRatio: number;
  audienceWatchRatio: number;
  relativeRetentionPerformance: number;
}

/**
 * Fetches the audience-retention curve for a single video, from its publish
 * date through today. One row per `elapsedVideoTimeRatio` bucket (YouTube
 * buckets these itself — typically ~100 points spanning 0 to 1).
 */
export async function videoRetentionCurve(
  accessToken: string,
  videoId: string,
  publishedAt: Date,
): Promise<RetentionCurvePoint[]> {
  const params = new URLSearchParams({
    ids: "channel==MINE",
    startDate: toDateParam(publishedAt),
    endDate: toDateParam(new Date()),
    metrics: "audienceWatchRatio,relativeRetentionPerformance",
    dimensions: "elapsedVideoTimeRatio",
    filters: `video==${videoId}`,
  });

  const data = await analyticsFetch(`${REPORTS_URL}?${params.toString()}`, accessToken);

  return rowsToObjects(data).map((row) => ({
    elapsedVideoTimeRatio: Number(row.elapsedVideoTimeRatio ?? 0),
    audienceWatchRatio: Number(row.audienceWatchRatio ?? 0),
    relativeRetentionPerformance: Number(row.relativeRetentionPerformance ?? 0),
  }));
}

export interface VideoPerformanceRow {
  videoId: string;
  views: number;
  averageViewDuration: number;
  averageViewPercentage: number;
  impressions: number;
  impressionsClickThroughRate: number;
}

/**
 * Fetches views/watch-time/impression metrics for multiple videos in a
 * single batched call (the `video` dimension puts one row per video id in
 * the response), from `since` through today.
 */
export async function videoPerformance(
  accessToken: string,
  videoIds: string[],
  since: Date,
): Promise<Map<string, VideoPerformanceRow>> {
  if (videoIds.length === 0) return new Map();

  const params = new URLSearchParams({
    ids: "channel==MINE",
    startDate: toDateParam(since),
    endDate: toDateParam(new Date()),
    metrics: "views,averageViewDuration,averageViewPercentage,impressions,impressionsClickThroughRate",
    dimensions: "video",
    filters: `video==${videoIds.join(",")}`,
  });

  const data = await analyticsFetch(`${REPORTS_URL}?${params.toString()}`, accessToken);

  const result = new Map<string, VideoPerformanceRow>();
  for (const row of rowsToObjects(data)) {
    const videoId = String(row.video ?? "");
    if (!videoId) continue;
    result.set(videoId, {
      videoId,
      views: Number(row.views ?? 0),
      averageViewDuration: Number(row.averageViewDuration ?? 0),
      averageViewPercentage: Number(row.averageViewPercentage ?? 0),
      impressions: Number(row.impressions ?? 0),
      impressionsClickThroughRate: Number(row.impressionsClickThroughRate ?? 0),
    });
  }
  return result;
}
