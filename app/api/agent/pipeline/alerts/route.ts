import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import { handlePipelineError } from "@/lib/pipeline-errors";
import { sendSlackText } from "@/lib/slack";
import { pipelineBodySchema } from "@/lib/validation/pipeline";
import {
  channelRecentVideos,
  channelStats,
  isChannelId,
  searchVideos,
  videoStats,
  YoutubeQuotaExceededError,
} from "@/lib/youtube";
import type { AlertType, Prisma } from "@/lib/generated/prisma/client";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TRENDING_VIEW_THRESHOLD = 50_000;

interface AlertCandidate {
  videoId: string;
  payload: Prisma.InputJsonValue;
  slackText: string;
}

/**
 * Returns the subset of candidates that were NOT already alerted for this
 * tenant/type in the last 7 days (single findMany instead of one query per
 * candidate), also deduping repeats within the candidate list itself.
 */
async function filterAlreadyAlerted(
  tenantId: string,
  type: AlertType,
  since: Date,
  candidates: AlertCandidate[],
): Promise<AlertCandidate[]> {
  if (candidates.length === 0) return [];

  const recentAlerts = await prisma.alert.findMany({
    where: { tenantId, type, firedAt: { gte: since } },
    select: { payload: true },
  });
  const alertedVideoIds = new Set<string>();
  for (const alert of recentAlerts) {
    const videoId = (alert.payload as { videoId?: unknown } | null)?.videoId;
    if (typeof videoId === "string") alertedVideoIds.add(videoId);
  }

  const fresh: AlertCandidate[] = [];
  for (const candidate of candidates) {
    if (alertedVideoIds.has(candidate.videoId)) continue;
    alertedVideoIds.add(candidate.videoId); // in-run dedupe
    fresh.push(candidate);
  }
  return fresh;
}

async function fireAlerts(
  tenantId: string,
  type: AlertType,
  candidates: AlertCandidate[],
  slackWebhookUrl: string | null | undefined,
  warnings: string[],
): Promise<number> {
  if (candidates.length === 0) return 0;

  const { count } = await prisma.alert.createMany({
    data: candidates.map((c) => ({ tenantId, type, payload: c.payload })),
  });

  if (slackWebhookUrl) {
    for (const candidate of candidates) {
      const result = await sendSlackText(slackWebhookUrl, candidate.slackText);
      if (!result.ok) {
        warnings.push(`Slack alert delivery failed: ${result.detail}`);
      }
    }
  }

  return count;
}

/**
 * POST /api/agent/pipeline/alerts
 *
 * Two independent checks:
 *  1. Competitor videos from the last 7 days whose title matches a target
 *     keyword (channels.list + playlistItems.list only, no search.list).
 *     The lookback intentionally matches the 7-day dedupe window: n8n's
 *     cadence isn't guaranteed, so a 24h lookback could silently miss
 *     videos published between runs — the dedupe window already prevents
 *     the same video from alerting twice.
 *  2. Trending videos in the tenant's niche with >50k views not published
 *     by a known competitor (uses the one search.list call for this route).
 */
export async function POST(request: NextRequest) {
  const authError = requireAgentKey(request);
  if (authError) return authError;

  const body = await request.json().catch(() => null);
  const parsed = pipelineBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const { tenantId } = parsed.data;

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { config: true },
  });
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  const warnings: string[] = [];

  try {
    const competitors = await prisma.competitor.findMany({ where: { tenantId, isActive: true } });
    const targetKeywords = (tenant.config?.targetKeywords ?? []).map((k) => k.toLowerCase());
    const slackWebhookUrl = tenant.config?.slackWebhookUrl;
    const sevenDaysAgo = new Date(Date.now() - SEVEN_DAYS_MS);

    // Only resolved competitors have a real YouTube channel id to compare
    // against; an unresolved handle/URL (e.g. "@SomeChannel") can never
    // match a search result's channelId, so it must be excluded from both
    // the keyword-video loop AND the trending-uncovered exclusion set below
    // (otherwise an unresolved competitor's own trending video would
    // incorrectly fire as "uncovered").
    const resolvedCompetitors = competitors.filter((c) => isChannelId(c.youtubeChannelId));
    const unresolvedCount = competitors.length - resolvedCompetitors.length;
    if (unresolvedCount > 0) {
      warnings.push(
        `Skipped ${unresolvedCount} unresolved competitor channel(s) (run /api/agent/pipeline/competitors first)`,
      );
    }

    let alertsFired = 0;

    // --- Check 1: competitor videos matching a target keyword ---------------
    if (targetKeywords.length === 0) {
      warnings.push("No target keywords configured; skipping competitor keyword-video check");
    } else if (resolvedCompetitors.length > 0) {
      try {
        const stats = await channelStats(resolvedCompetitors.map((c) => c.youtubeChannelId));

        // One uploads-playlist walk per competitor, all independent — run
        // them in parallel. Quota errors reject the whole Promise.all and
        // propagate; anything else becomes a per-competitor warning.
        const perCompetitor = await Promise.all(
          resolvedCompetitors.map(
            async (
              competitor,
            ): Promise<{ candidates: AlertCandidate[]; warning?: string }> => {
              const channelStat = stats.get(competitor.youtubeChannelId);
              if (!channelStat) {
                return {
                  candidates: [],
                  warning: `No channel stats for competitor ${competitor.id} in keyword-alert check`,
                };
              }

              try {
                const recentVideos = await channelRecentVideos(
                  channelStat.uploadsPlaylistId,
                  sevenDaysAgo,
                );

                const candidates: AlertCandidate[] = [];
                for (const video of recentVideos) {
                  const titleLower = video.title.toLowerCase();
                  const matchedKeyword = targetKeywords.find((kw) => titleLower.includes(kw));
                  if (!matchedKeyword) continue;

                  candidates.push({
                    videoId: video.videoId,
                    payload: {
                      videoId: video.videoId,
                      title: video.title,
                      competitorId: competitor.id,
                      channelId: competitor.youtubeChannelId,
                      matchedKeyword,
                    },
                    slackText: `🚨 New competitor video matches keyword "${matchedKeyword}": ${video.title}`,
                  });
                }
                return { candidates };
              } catch (err) {
                if (err instanceof YoutubeQuotaExceededError) throw err;
                return {
                  candidates: [],
                  warning: `Failed keyword-video check for competitor ${competitor.id}: ${
                    err instanceof Error ? err.message : String(err)
                  }`,
                };
              }
            },
          ),
        );

        const keywordCandidates: AlertCandidate[] = [];
        for (const result of perCompetitor) {
          if (result.warning) warnings.push(result.warning);
          keywordCandidates.push(...result.candidates);
        }

        const freshKeywordCandidates = await filterAlreadyAlerted(
          tenantId,
          "COMPETITOR_KEYWORD_VIDEO",
          sevenDaysAgo,
          keywordCandidates,
        );
        alertsFired += await fireAlerts(
          tenantId,
          "COMPETITOR_KEYWORD_VIDEO",
          freshKeywordCandidates,
          slackWebhookUrl,
          warnings,
        );
      } catch (err) {
        if (err instanceof YoutubeQuotaExceededError) throw err;
        warnings.push(
          `Competitor keyword-video check failed: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    // --- Check 2: trending videos not covered by a known competitor --------
    const nicheKeyword = tenant.niche || targetKeywords[0];
    if (!nicheKeyword) {
      warnings.push("No niche or target keyword configured; skipping trending-uncovered check");
    } else {
      try {
        const searchResults = await searchVideos(nicheKeyword, sevenDaysAgo, 15);
        const ids = searchResults.map((r) => r.videoId);
        const stats = ids.length > 0 ? await videoStats(ids) : new Map();
        const competitorChannelIds = new Set(resolvedCompetitors.map((c) => c.youtubeChannelId));

        const trendingCandidates: AlertCandidate[] = [];
        for (const result of searchResults) {
          const videoStat = stats.get(result.videoId);
          if (!videoStat) continue;
          if (videoStat.views <= TRENDING_VIEW_THRESHOLD) continue;
          if (competitorChannelIds.has(result.channelId)) continue;

          trendingCandidates.push({
            videoId: result.videoId,
            payload: {
              videoId: result.videoId,
              title: videoStat.title,
              channelId: result.channelId,
              channelTitle: result.channelTitle,
              views: videoStat.views,
            },
            slackText: `🚨 Trending uncovered video: ${videoStat.title} (${videoStat.views.toLocaleString()} views)`,
          });
        }

        const freshTrendingCandidates = await filterAlreadyAlerted(
          tenantId,
          "TRENDING_UNCOVERED",
          sevenDaysAgo,
          trendingCandidates,
        );
        alertsFired += await fireAlerts(
          tenantId,
          "TRENDING_UNCOVERED",
          freshTrendingCandidates,
          slackWebhookUrl,
          warnings,
        );
      } catch (err) {
        if (err instanceof YoutubeQuotaExceededError) throw err;
        warnings.push(
          `Trending-uncovered search failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return NextResponse.json({ alertsFired, warnings }, { status: 200 });
  } catch (err) {
    return handlePipelineError(err, "alerts");
  }
}
