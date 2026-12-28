import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import { handlePipelineError } from "@/lib/pipeline-errors";
import { pipelineBodySchema } from "@/lib/validation/pipeline";
import { getWeekStart } from "@/lib/week";
import {
  channelRecentVideos,
  channelStats,
  isChannelId,
  resolveChannel,
  videoStats,
  YoutubeQuotaExceededError,
  type RecentVideo,
  type VideoStats,
} from "@/lib/youtube";
import type { Prisma } from "@/lib/generated/prisma/client";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_TOPICS = 10;

interface ResolvedCompetitor {
  id: string;
  channelId: string;
}

/**
 * POST /api/agent/pipeline/competitors
 *
 * For each active competitor of the tenant: resolves its channel id if
 * needed, pulls current stats + recent videos from YouTube, and upserts
 * this week's CompetitorSnapshot.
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

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  const warnings: string[] = [];

  try {
    const competitors = await prisma.competitor.findMany({
      where: { tenantId, isActive: true },
    });

    // Resolve stored handles/URLs to real channel ids in parallel — each
    // resolution is an independent YouTube lookup. A quota error rejects
    // the whole Promise.all and propagates to the 429 handler; any other
    // per-competitor failure becomes a warning.
    const resolutionResults = await Promise.all(
      competitors.map(
        async (
          competitor,
        ): Promise<{ resolved?: ResolvedCompetitor; warning?: string }> => {
          let channelId = competitor.youtubeChannelId;

          if (!isChannelId(channelId)) {
            try {
              const resolved = await resolveChannel(channelId);
              if (!resolved) {
                return {
                  warning: `Could not resolve channel for competitor ${competitor.id} (${channelId})`,
                };
              }
              channelId = resolved.channelId;
              await prisma.competitor.update({
                where: { id: competitor.id },
                data: { youtubeChannelId: channelId },
              });
            } catch (err) {
              if (err instanceof YoutubeQuotaExceededError) throw err;
              return {
                warning: `Failed to resolve channel for competitor ${competitor.id}: ${
                  err instanceof Error ? err.message : String(err)
                }`,
              };
            }
          }

          return { resolved: { id: competitor.id, channelId } };
        },
      ),
    );

    const resolvedCompetitors: ResolvedCompetitor[] = [];
    for (const result of resolutionResults) {
      if (result.warning) warnings.push(result.warning);
      if (result.resolved) resolvedCompetitors.push(result.resolved);
    }

    if (resolvedCompetitors.length === 0) {
      return NextResponse.json(
        { competitors: competitors.length, snapshots: 0, warnings },
        { status: 200 },
      );
    }

    const stats = await channelStats(resolvedCompetitors.map((c) => c.channelId));

    const weekStart = getWeekStart(parsed.data.weekStart ?? new Date());
    const thirtyDaysAgo = new Date(Date.now() - THIRTY_DAYS_MS);

    // Fetch each competitor's last-30-days uploads once (uploads playlist is
    // reverse-chronological) and derive "this week" counts by filtering that
    // same list, instead of making a second, separate 7-day
    // channelRecentVideos call per competitor. This halves the
    // playlistItems.list calls for this step versus fetching both windows
    // independently. Fetches run in parallel — one uploads playlist per
    // competitor, all independent.
    const recentResults = await Promise.all(
      resolvedCompetitors.map(
        async (
          competitor,
        ): Promise<{ competitorId: string; videos?: RecentVideo[]; warning?: string }> => {
          const channelStat = stats.get(competitor.channelId);
          if (!channelStat) {
            return {
              competitorId: competitor.id,
              warning: `No channel stats returned for competitor ${competitor.id} (${competitor.channelId})`,
            };
          }
          try {
            const videos = await channelRecentVideos(
              channelStat.uploadsPlaylistId,
              thirtyDaysAgo,
            );
            return { competitorId: competitor.id, videos };
          } catch (err) {
            if (err instanceof YoutubeQuotaExceededError) throw err;
            return {
              competitorId: competitor.id,
              warning: `Failed to fetch recent videos for competitor ${competitor.id}: ${
                err instanceof Error ? err.message : String(err)
              }`,
            };
          }
        },
      ),
    );

    const competitorVideos = new Map<string, RecentVideo[]>();
    const allVideoIds: string[] = [];
    for (const result of recentResults) {
      if (result.warning) warnings.push(result.warning);
      if (result.videos) {
        competitorVideos.set(result.competitorId, result.videos);
        allVideoIds.push(...result.videos.map((v) => v.videoId));
      }
    }

    const videoStatsMap =
      allVideoIds.length > 0 ? await videoStats(allVideoIds) : new Map<string, VideoStats>();

    // Latest prior snapshot per competitor in ONE query (ordered desc, first
    // occurrence per competitor wins) instead of a findFirst per competitor.
    const priorSnapshots = await prisma.competitorSnapshot.findMany({
      where: {
        competitorId: { in: resolvedCompetitors.map((c) => c.id) },
        weekStart: { lt: weekStart },
      },
      orderBy: { weekStart: "desc" },
      select: { competitorId: true, subscriberCount: true },
    });
    const priorSubscribersByCompetitor = new Map<string, number>();
    for (const snapshot of priorSnapshots) {
      if (!priorSubscribersByCompetitor.has(snapshot.competitorId)) {
        priorSubscribersByCompetitor.set(snapshot.competitorId, snapshot.subscriberCount);
      }
    }

    let snapshotCount = 0;

    for (const competitor of resolvedCompetitors) {
      try {
        const channelStat = stats.get(competitor.channelId);
        if (!channelStat) continue; // already warned above

        const videos30d = competitorVideos.get(competitor.id) ?? [];
        // "This week" is the calendar ISO week (Monday 00:00 UTC), matching
        // the weekStart the snapshot itself is keyed on — not a rolling
        // 7-day trailing window, which would drift across the week boundary.
        const videosThisWeek = videos30d.filter(
          (v) => new Date(v.publishedAt) >= weekStart,
        );

        const withStats: { videoId: string; title: string; stats: VideoStats }[] = [];
        for (const video of videos30d) {
          const videoStat = videoStatsMap.get(video.videoId);
          if (videoStat) withStats.push({ ...video, stats: videoStat });
        }
        withStats.sort((a, b) => b.stats.views - a.stats.views);

        const top = withStats[0];
        const topVideoId = top?.videoId;
        const topVideoTitle = top?.title;
        const topVideoViews = top?.stats.views;

        const totalViews = withStats.reduce((sum, v) => sum + v.stats.views, 0);
        const avgViews30d =
          withStats.length > 0 ? Math.round(totalViews / withStats.length) : 0;

        const topicsCovered = new Set<string>();
        for (const video of withStats.slice(0, 5)) {
          for (const tag of video.stats.tags) {
            if (topicsCovered.size >= MAX_TOPICS) break;
            topicsCovered.add(tag);
          }
        }

        const subscriberDelta =
          channelStat.subscriberCount -
          (priorSubscribersByCompetitor.get(competitor.id) ?? 0);

        const data = {
          competitorId: competitor.id,
          weekStart,
          subscriberCount: channelStat.subscriberCount,
          subscriberDelta,
          videosPublishedThisWeek: videosThisWeek.length,
          avgViews30d,
          topVideoId,
          topVideoTitle,
          topVideoViews,
          topicsCovered: Array.from(topicsCovered),
        } satisfies Prisma.CompetitorSnapshotUncheckedCreateInput;

        await prisma.competitorSnapshot.upsert({
          where: {
            competitorId_weekStart: { competitorId: competitor.id, weekStart },
          },
          create: data,
          update: data,
        });
        snapshotCount += 1;
      } catch (err) {
        if (err instanceof YoutubeQuotaExceededError) throw err;
        warnings.push(
          `Failed to build snapshot for competitor ${competitor.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    return NextResponse.json(
      { competitors: competitors.length, snapshots: snapshotCount, warnings },
      { status: 200 },
    );
  } catch (err) {
    return handlePipelineError(err, "competitors");
  }
}
