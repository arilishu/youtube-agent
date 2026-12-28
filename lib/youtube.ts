/**
 * YouTube Data API v3 client (fetch-based, no SDK).
 *
 * QUOTA BUDGET (per Google's published costs — see
 * https://developers.google.com/youtube/v3/determine_quota_cost):
 *   - search.list          = 100 units per call (EXPENSIVE — minimize usage)
 *   - channels.list        ≈ 1 unit per call, regardless of how many ids are
 *                            batched into a single comma-joined request
 *   - playlistItems.list   ≈ 1 unit per call (per page), regardless of
 *                            maxResults
 *   - videos.list          ≈ 1 unit per call, regardless of how many ids are
 *                            batched into a single comma-joined request
 *   - commentThreads.list  ≈ 1 unit per call, regardless of maxResults
 *
 * Because channels.list/videos.list accept up to 50 comma-separated ids per
 * call for ~1 unit total, ALWAYS batch ids instead of looping one-id-at-a-time.
 * Similarly, prefer `channelRecentVideos()` (which walks a channel's uploads
 * playlist via playlistItems.list) over `searchVideos()` (search.list)
 * whenever the goal is "recent videos by a known channel" — search.list
 * costs 100x more per call.
 */

const BASE_URL = "https://www.googleapis.com/youtube/v3";
const BATCH_SIZE = 50;

// A real YouTube channel id is always "UC" followed by 22 url-safe chars.
// The Competitor model has no explicit "resolved" flag, so anything stored
// in Competitor.youtubeChannelId that does NOT match this shape is treated
// as an unresolved handle/URL still needing a resolveChannel() lookup.
const CHANNEL_ID_RE = /^UC[\w-]{22}$/;

export function isChannelId(value: string): boolean {
  return CHANNEL_ID_RE.test(value);
}

export class YoutubeQuotaExceededError extends Error {}

/**
 * Thrown by the user-token (OAuth Bearer) helpers below when the token's
 * Google account never granted YouTube scopes, or the grant has since been
 * revoked — a 403 with reason `insufficientPermissions`/`insufficientScopes`.
 * Callers (the settings "connect channel" action, the retention pipeline)
 * map this to a "sign out and sign back in granting YouTube access" message
 * instead of a crash.
 */
export class YoutubeInsufficientScopeError extends Error {}

/**
 * Internal error type used to preserve the API's `error.errors[0].reason`
 * string so callers (specifically `videoComments`) can react to specific
 * reasons like `commentsDisabled` without every caller having to re-parse
 * the response body. Not exported — external callers should only need to
 * distinguish `YoutubeQuotaExceededError`/`YoutubeInsufficientScopeError`
 * from "everything else".
 */
class YoutubeApiError extends Error {
  readonly status: number;
  readonly reason?: string;

  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

interface YoutubeApiErrorBody {
  error?: {
    code?: number;
    message?: string;
    errors?: { reason?: string; message?: string }[];
  };
}

function apiKey(): string {
  return process.env.YOUTUBE_API_KEY ?? "";
}

async function youtubeFetch<T = unknown>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as YoutubeApiErrorBody | null;
    const reason = body?.error?.errors?.[0]?.reason;
    const message = body?.error?.message ?? response.statusText;

    // Conservative quota detection: an explicit quotaExceeded reason is
    // obviously quota, but a 403 whose reason CANNOT be parsed (empty or
    // non-JSON body) is also treated as quota. Downgrading such a 403 to a
    // generic error would let per-item warning handlers in the routes
    // swallow it, and the pipeline would keep burning quota all run long.
    // Parseable non-quota 403 reasons (e.g. commentsDisabled) still fall
    // through to YoutubeApiError below.
    if (response.status === 403 && (reason === "quotaExceeded" || reason === undefined)) {
      throw new YoutubeQuotaExceededError(message ?? "YouTube API quota exceeded");
    }

    throw new YoutubeApiError(
      `YouTube API request failed (${response.status}): ${message}`,
      response.status,
      reason,
    );
  }
  return response.json() as Promise<T>;
}

/**
 * Same response/error handling as `youtubeFetch`, but authorizes via a
 * user's OAuth Bearer token instead of the app's API key — used by the
 * "connect my channel" flow, where the request must be scoped to that
 * specific signed-in user's own YouTube account rather than any public
 * channel/video. A 403 with reason `insufficientPermissions`/
 * `insufficientScopes` (the token's Google account never granted YouTube
 * access, or the grant was revoked) throws `YoutubeInsufficientScopeError`
 * instead of the generic `YoutubeApiError`.
 */
async function youtubeFetchWithToken<T = unknown>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as YoutubeApiErrorBody | null;
    const reason = body?.error?.errors?.[0]?.reason;
    const message = body?.error?.message ?? response.statusText;

    if (response.status === 403 && (reason === "insufficientPermissions" || reason === "insufficientScopes")) {
      throw new YoutubeInsufficientScopeError(
        message ?? "Google account has not granted YouTube access",
      );
    }

    throw new YoutubeApiError(
      `YouTube API request failed (${response.status}): ${message}`,
      response.status,
      reason,
    );
  }
  return response.json() as Promise<T>;
}

/**
 * Extracts a best-effort YouTube channel handle in "@handle" form from a
 * raw handle ("mkbhd", "@mkbhd") or a channel URL — with or without scheme
 * ("youtube.com/@mkbhd", "https://www.youtube.com/@mkbhd/videos",
 * "youtube.com/c/SomeChannel").
 *
 * This is the single canonical handle parser for the whole app —
 * lib/validation/onboarding.ts re-exports it — so onboarding input and
 * pipeline resolution can never diverge on how a handle/URL is parsed.
 */
export function normalizeChannelHandle(input: string): string {
  let value = input.trim();
  value = value.replace(/^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\//i, "");
  value = value.replace(/^(?:c|user)\//i, "");
  value = value.replace(/^@/, "");
  value = value.split(/[/?#]/)[0] ?? value;
  return `@${value}`;
}

interface ChannelsListResponse {
  items?: {
    id: string;
    snippet?: { title?: string };
    statistics?: {
      subscriberCount?: string;
      videoCount?: string;
      viewCount?: string;
    };
    contentDetails?: {
      relatedPlaylists?: { uploads?: string };
    };
  }[];
}

interface SearchListResponse {
  items?: {
    id?: { videoId?: string; channelId?: string };
    snippet?: {
      title?: string;
      channelId?: string;
      channelTitle?: string;
      publishedAt?: string;
    };
  }[];
}

interface PlaylistItemsListResponse {
  items?: {
    snippet?: {
      title?: string;
      publishedAt?: string;
      resourceId?: { videoId?: string };
    };
    contentDetails?: { videoId?: string; videoPublishedAt?: string };
  }[];
  nextPageToken?: string;
}

interface VideosListResponse {
  items?: {
    id: string;
    snippet?: {
      title?: string;
      tags?: string[];
      publishedAt?: string;
      channelId?: string;
    };
    statistics?: {
      viewCount?: string;
      likeCount?: string;
      commentCount?: string;
    };
    contentDetails?: { duration?: string };
  }[];
}

interface CommentThreadsListResponse {
  items?: {
    snippet?: {
      topLevelComment?: {
        snippet?: {
          textDisplay?: string;
          authorDisplayName?: string;
          likeCount?: number;
        };
      };
    };
  }[];
}

/**
 * Resolves a channel handle or URL to its real channel id via
 * channels.list?forHandle=..., falling back to search.list (100 units) if
 * the handle lookup finds nothing — e.g. legacy custom URL slugs that
 * aren't real @handles.
 */
export async function resolveChannel(
  handleOrUrl: string,
): Promise<{ channelId: string; title: string } | null> {
  const handle = normalizeChannelHandle(handleOrUrl);
  const key = apiKey();

  const byHandleUrl = `${BASE_URL}/channels?forHandle=${encodeURIComponent(handle)}&part=snippet&key=${key}`;
  const byHandle = await youtubeFetch<ChannelsListResponse>(byHandleUrl);
  const handleItem = byHandle.items?.[0];
  if (handleItem) {
    return { channelId: handleItem.id, title: handleItem.snippet?.title ?? handle };
  }

  // Fallback: search.list costs 100 quota units per call — only reached
  // when the forHandle lookup finds nothing.
  const searchUrl = `${BASE_URL}/search?q=${encodeURIComponent(handleOrUrl)}&type=channel&part=snippet&maxResults=1&key=${key}`;
  const searchResult = await youtubeFetch<SearchListResponse>(searchUrl);
  const searchItem = searchResult.items?.[0];
  const channelId = searchItem?.id?.channelId ?? searchItem?.snippet?.channelId;
  if (searchItem && channelId) {
    return { channelId, title: searchItem.snippet?.title ?? handle };
  }

  return null;
}

/**
 * Fetches the signed-in user's own channel via channels.list?mine=true,
 * authorized with the user's Google OAuth Bearer token (see
 * lib/google-oauth.ts) — unlike `resolveChannel`, which resolves a public
 * handle/URL via the app's API key. Used only by the "connect my channel"
 * settings action and the retention pipeline. Returns `null` if the Google
 * account has no YouTube channel at all (distinct from a scope problem,
 * which throws `YoutubeInsufficientScopeError` instead).
 */
export async function myChannel(accessToken: string): Promise<{ channelId: string; title: string } | null> {
  const url = `${BASE_URL}/channels?mine=true&part=snippet`;
  const data = await youtubeFetchWithToken<ChannelsListResponse>(url, accessToken);
  const item = data.items?.[0];
  if (!item) return null;
  return { channelId: item.id, title: item.snippet?.title ?? "" };
}

export interface ChannelStats {
  subscriberCount: number;
  videoCount: number;
  viewCount: number;
  uploadsPlaylistId: string;
}

/**
 * Fetches statistics + uploads-playlist id for multiple channels, batched
 * in groups of 50 comma-joined ids (~1 unit per batch, regardless of size).
 */
export async function channelStats(channelIds: string[]): Promise<Map<string, ChannelStats>> {
  const key = apiKey();
  const result = new Map<string, ChannelStats>();

  for (let i = 0; i < channelIds.length; i += BATCH_SIZE) {
    const batch = channelIds.slice(i, i + BATCH_SIZE);
    if (batch.length === 0) continue;
    const url = `${BASE_URL}/channels?id=${batch.join(",")}&part=statistics,contentDetails&key=${key}`;
    const data = await youtubeFetch<ChannelsListResponse>(url);

    for (const item of data.items ?? []) {
      result.set(item.id, {
        subscriberCount: Number(item.statistics?.subscriberCount ?? 0),
        videoCount: Number(item.statistics?.videoCount ?? 0),
        viewCount: Number(item.statistics?.viewCount ?? 0),
        uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads ?? "",
      });
    }
  }

  return result;
}

export interface RecentVideo {
  videoId: string;
  title: string;
  publishedAt: string;
}

/**
 * Walks a channel's uploads playlist (reverse-chronological) via
 * playlistItems.list, paginating until items published before
 * `publishedAfter` are reached or there are no more pages. ~1 unit per
 * page regardless of maxResults.
 */
export async function channelRecentVideos(
  uploadsPlaylistId: string,
  publishedAfter: Date,
): Promise<RecentVideo[]> {
  if (!uploadsPlaylistId) return [];

  const key = apiKey();
  const results: RecentVideo[] = [];
  let pageToken: string | undefined;

  do {
    const pageParam = pageToken ? `&pageToken=${pageToken}` : "";
    const url = `${BASE_URL}/playlistItems?playlistId=${uploadsPlaylistId}&part=snippet,contentDetails&maxResults=50&key=${key}${pageParam}`;
    const data = await youtubeFetch<PlaylistItemsListResponse>(url);
    const items = data.items ?? [];

    let hitOlderVideo = false;
    for (const item of items) {
      const videoId = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
      const publishedAt = item.contentDetails?.videoPublishedAt ?? item.snippet?.publishedAt;
      if (!videoId || !publishedAt) continue;

      if (new Date(publishedAt) < publishedAfter) {
        // Uploads playlist is reverse-chronological, so once we see one
        // video older than the cutoff, everything after it is older too.
        hitOlderVideo = true;
        continue;
      }

      results.push({ videoId, title: item.snippet?.title ?? "", publishedAt });
    }

    pageToken = data.nextPageToken;
    if (hitOlderVideo) break;
  } while (pageToken);

  return results;
}

const DEFAULT_RETENTION_WINDOW_DAYS = 90;
const DEFAULT_RETENTION_MAX_VIDEOS = 15;

/**
 * Lists the most-recent videos published within a given channel — used by
 * the retention pipeline, which only has the tenant's channel id (not an
 * already-resolved uploads-playlist id like `channelRecentVideos` expects).
 * Resolves the uploads playlist via `channelStats` (~1 unit) then walks it
 * via `channelRecentVideos` (~1 unit/page), both API-key calls — the
 * retention-specific piece is just the "within N days, capped at M" framing.
 */
export async function channelRecentVideosByChannelId(
  channelId: string,
  options?: { withinDays?: number; maxResults?: number },
): Promise<RecentVideo[]> {
  const withinDays = options?.withinDays ?? DEFAULT_RETENTION_WINDOW_DAYS;
  const maxResults = options?.maxResults ?? DEFAULT_RETENTION_MAX_VIDEOS;
  const publishedAfter = new Date(Date.now() - withinDays * 24 * 60 * 60 * 1000);

  const stats = await channelStats([channelId]);
  const uploadsPlaylistId = stats.get(channelId)?.uploadsPlaylistId;
  if (!uploadsPlaylistId) return [];

  const videos = await channelRecentVideos(uploadsPlaylistId, publishedAfter);
  return videos.slice(0, maxResults);
}

export interface VideoStats {
  title: string;
  views: number;
  likes: number;
  comments: number;
  duration: string;
  tags: string[];
  publishedAt: string;
  channelId: string;
}

/**
 * Fetches statistics/snippet/contentDetails for multiple videos, batched in
 * groups of 50 comma-joined ids (~1 unit per batch, regardless of size).
 */
export async function videoStats(videoIds: string[]): Promise<Map<string, VideoStats>> {
  const key = apiKey();
  const result = new Map<string, VideoStats>();

  for (let i = 0; i < videoIds.length; i += BATCH_SIZE) {
    const batch = videoIds.slice(i, i + BATCH_SIZE);
    if (batch.length === 0) continue;
    const url = `${BASE_URL}/videos?id=${batch.join(",")}&part=snippet,statistics,contentDetails&key=${key}`;
    const data = await youtubeFetch<VideosListResponse>(url);

    for (const item of data.items ?? []) {
      result.set(item.id, {
        title: item.snippet?.title ?? "",
        views: Number(item.statistics?.viewCount ?? 0),
        likes: Number(item.statistics?.likeCount ?? 0),
        comments: Number(item.statistics?.commentCount ?? 0),
        duration: item.contentDetails?.duration ?? "",
        tags: item.snippet?.tags ?? [],
        publishedAt: item.snippet?.publishedAt ?? "",
        channelId: item.snippet?.channelId ?? "",
      });
    }
  }

  return result;
}

export interface SearchVideoResult {
  videoId: string;
  title: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
}

/**
 * search.list costs 100 quota units PER CALL — use sparingly, and prefer
 * channelRecentVideos() when the target channel is already known.
 */
export async function searchVideos(
  keyword: string,
  publishedAfter: Date,
  maxResults: number,
): Promise<SearchVideoResult[]> {
  const key = apiKey();
  const url =
    `${BASE_URL}/search?q=${encodeURIComponent(keyword)}&type=video&order=viewCount` +
    `&publishedAfter=${encodeURIComponent(publishedAfter.toISOString())}` +
    `&maxResults=${maxResults}&part=snippet&key=${key}`;

  const data = await youtubeFetch<SearchListResponse>(url);

  const results: SearchVideoResult[] = [];
  for (const item of data.items ?? []) {
    const videoId = item.id?.videoId;
    if (!videoId) continue;
    results.push({
      videoId,
      title: item.snippet?.title ?? "",
      channelId: item.snippet?.channelId ?? "",
      channelTitle: item.snippet?.channelTitle ?? "",
      publishedAt: item.snippet?.publishedAt ?? "",
    });
  }
  return results;
}

export interface VideoComment {
  text: string;
  author: string;
  likeCount: number;
}

/**
 * Fetches top-level comments for a video, ordered by relevance. If comments
 * are disabled on the video (403 commentsDisabled), returns [] instead of
 * throwing — this is a normal, expected state for many videos.
 */
export async function videoComments(videoId: string, max: number): Promise<VideoComment[]> {
  const key = apiKey();
  const clampedMax = Math.min(max, 100);
  const url = `${BASE_URL}/commentThreads?videoId=${videoId}&part=snippet&order=relevance&maxResults=${clampedMax}&key=${key}`;

  try {
    const data = await youtubeFetch<CommentThreadsListResponse>(url);
    const comments: VideoComment[] = [];
    for (const item of data.items ?? []) {
      const topLevel = item.snippet?.topLevelComment?.snippet;
      if (!topLevel) continue;
      comments.push({
        text: topLevel.textDisplay ?? "",
        author: topLevel.authorDisplayName ?? "",
        likeCount: Number(topLevel.likeCount ?? 0),
      });
    }
    return comments;
  } catch (err) {
    if (err instanceof YoutubeApiError && err.reason === "commentsDisabled") {
      return [];
    }
    throw err;
  }
}
