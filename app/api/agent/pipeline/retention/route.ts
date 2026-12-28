import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import { handlePipelineError } from "@/lib/pipeline-errors";
import { pipelineBodySchema, retentionAiResponseSchema, retentionSuggestionItemSchema } from "@/lib/validation/pipeline";
import { getGoogleAccessToken } from "@/lib/google-oauth";
import { channelRecentVideosByChannelId, videoStats } from "@/lib/youtube";
import {
  videoPerformance,
  videoRetentionCurve,
  YoutubeAnalyticsInsufficientScopeError,
  type RetentionCurvePoint,
} from "@/lib/youtube-analytics";
import {
  findBiggestDropOff,
  findDeadZones,
  findRewatchSpikes,
  formatTimestamp,
  parseIso8601Duration,
  type DeadZone,
  type DropOffPoint,
  type RewatchSpike,
} from "@/lib/retention-analysis";
import { chatJSON } from "@/lib/ai";
import { Prisma } from "@/lib/generated/prisma/client";

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

interface VideoAnalysis {
  videoId: string;
  title: string;
  durationSeconds: number;
  curve: RetentionCurvePoint[];
  avgViewDuration: number | null;
  avgViewPercentage: number | null;
  ctr: number | null;
  dropOff: DropOffPoint | null;
  deadZones: DeadZone[];
  rewatchSpikes: RewatchSpike[];
}

/**
 * Builds the single user prompt covering every analyzed video for this run
 * — the pipeline makes exactly ONE `chatJSON` call total, never one per
 * video, regardless of how many videos are analyzed.
 */
function buildSuggestionsPrompt(analyses: VideoAnalysis[]): string {
  const videos = analyses.map((analysis) => ({
    videoId: analysis.videoId,
    title: analysis.title,
    durationSeconds: analysis.durationSeconds,
    biggestDropOff: analysis.dropOff
      ? {
          approxTimestamp: formatTimestamp(analysis.dropOff.approxTimestampSeconds),
          fromPercent: Math.round(analysis.dropOff.fromAudienceWatchRatio * 100),
          toPercent: Math.round(analysis.dropOff.toAudienceWatchRatio * 100),
        }
      : null,
    deadZones: analysis.deadZones.map((zone) => ({
      approxStart: formatTimestamp(zone.approxStartTimestampSeconds),
      approxEnd: formatTimestamp(zone.approxEndTimestampSeconds),
      dropPercentagePoints: zone.dropPercentagePoints,
    })),
    rewatchSpikes: analysis.rewatchSpikes.map((spike) => ({
      approxStart: formatTimestamp(spike.approxStartTimestampSeconds),
      approxEnd: formatTimestamp(spike.approxEndTimestampSeconds),
      increasePercentagePoints: spike.increasePercentagePoints,
    })),
  }));
  return JSON.stringify({ videos });
}

const SUGGESTIONS_SYSTEM_PROMPT =
  "You are a YouTube retention coach. You are given, for several of a creator's " +
  "videos, the biggest audience drop-off point, any 'dead zones' (concentrated " +
  "drop bursts), and any 'rewatch spikes' (segments viewers rewind to watch again) " +
  "detected from their YouTube Analytics retention curve. For EACH video, write ONE " +
  "specific, actionable suggestion in this exact style: \"Drop-off at 4:22 (62% -> " +
  "38%) — this is where X happens; consider Y.\" Reference the actual timestamp and " +
  "percentages given for that video. If a video has no notable drop-off/dead " +
  "zone/rewatch data, give a brief general retention tip for a video of that length " +
  "instead. Do not invent timestamps or percentages not present in the input.";

const SUGGESTIONS_SCHEMA_DESCRIPTION =
  'A JSON object of the shape { "suggestions": [ { "videoId": string (must be one ' +
  'of the videoId values given in the input), "suggestion": string } ] } — exactly ' +
  "one entry per video given in the input.";

/**
 * POST /api/agent/pipeline/retention
 *
 * For the tenant's own connected YouTube channel: pulls up to 15 recent
 * videos, fetches each one's retention curve + performance via YouTube
 * Analytics (using the connecting member's Google OAuth token), derives
 * drop-off/dead-zone/rewatch signals, gets ONE batched AI suggestion per
 * video from a single AI call, and upserts a RetentionAnalysis row per
 * video. Tenants that haven't connected a channel, or whose Google token is
 * unavailable, are skipped with a 200 (n8n calls this for every tenant on
 * every run) — never a hard error.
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

  const config = await prisma.tenantConfig.findUnique({ where: { tenantId } });
  if (!config?.youtubeConnectedByClerkUserId || !config.youtubeChannelId) {
    return NextResponse.json({ skipped: "channel_not_connected" }, { status: 200 });
  }

  const warnings: string[] = [];

  try {
    const googleToken = await getGoogleAccessToken(config.youtubeConnectedByClerkUserId);
    if (!googleToken) {
      warnings.push(
        `No Google OAuth token available for the connecting user (${config.youtubeConnectedByClerkUserId}) — they may need to reconnect their channel.`,
      );
      return NextResponse.json({ skipped: "token_unavailable", warnings }, { status: 200 });
    }

    const videos = await channelRecentVideosByChannelId(config.youtubeChannelId);
    if (videos.length === 0) {
      return NextResponse.json({ analyzed: 0, skippedVideos: 0, warnings }, { status: 200 });
    }

    const videoIds = videos.map((v) => v.videoId);
    const [videoStatsMap, performanceMap] = await Promise.all([
      videoStats(videoIds),
      videoPerformance(googleToken.token, videoIds, new Date(Date.now() - NINETY_DAYS_MS)),
    ]);

    // Curves are fetched one video at a time (the Analytics API's
    // elapsedVideoTimeRatio dimension can't be combined with a multi-video
    // filter without ambiguity), sequentially so a single insufficient-scope
    // 403 aborts the whole run immediately rather than firing N-1 more
    // doomed requests.
    const curvesByVideoId = new Map<string, RetentionCurvePoint[]>();
    for (const video of videos) {
      const publishedAt = new Date(video.publishedAt);
      curvesByVideoId.set(video.videoId, await videoRetentionCurve(googleToken.token, video.videoId, publishedAt));
    }

    // Everything above is read-only — no RetentionAnalysis row has been
    // written yet, so bailing out here (still inside the try) leaves the DB
    // untouched, satisfying "don't partially upsert" on a scope failure.
    const analyses: VideoAnalysis[] = [];
    for (const video of videos) {
      const curve = curvesByVideoId.get(video.videoId) ?? [];
      if (curve.length === 0) {
        warnings.push(`No retention data available yet for video ${video.videoId} (${video.title}).`);
        continue;
      }

      const stat = videoStatsMap.get(video.videoId);
      const durationSeconds = stat ? parseIso8601Duration(stat.duration) : 0;
      const performance = performanceMap.get(video.videoId);

      analyses.push({
        videoId: video.videoId,
        title: stat?.title ?? video.title,
        durationSeconds,
        curve,
        avgViewDuration: performance ? Math.round(performance.averageViewDuration) : null,
        avgViewPercentage: performance?.averageViewPercentage ?? null,
        ctr: performance?.impressionsClickThroughRate ?? null,
        dropOff: findBiggestDropOff(curve, durationSeconds),
        deadZones: findDeadZones(curve, durationSeconds),
        rewatchSpikes: findRewatchSpikes(curve, durationSeconds),
      });
    }

    if (analyses.length === 0) {
      return NextResponse.json({ analyzed: 0, skippedVideos: videos.length, warnings }, { status: 200 });
    }

    // Exactly ONE AI call for the whole run, covering every analyzed video.
    const suggestionsByVideoId = new Map<string, string>();
    const aiResponse = await chatJSON<unknown>(
      SUGGESTIONS_SYSTEM_PROMPT,
      buildSuggestionsPrompt(analyses),
      SUGGESTIONS_SCHEMA_DESCRIPTION,
    );
    const parsedAiResponse = retentionAiResponseSchema.safeParse(aiResponse);
    if (!parsedAiResponse.success) {
      warnings.push("AI retention-suggestions response was malformed; saving analyses without suggestions.");
    } else {
      for (const rawItem of parsedAiResponse.data.suggestions) {
        const itemResult = retentionSuggestionItemSchema.safeParse(rawItem);
        if (!itemResult.success) {
          warnings.push("Skipped a malformed retention suggestion item from the AI response.");
          continue;
        }
        suggestionsByVideoId.set(itemResult.data.videoId, itemResult.data.suggestion);
      }
    }

    let analyzedCount = 0;
    for (const analysis of analyses) {
      try {
        const data = {
          tenantId,
          youtubeVideoId: analysis.videoId,
          videoTitle: analysis.title,
          retentionCurve: analysis.curve as unknown as Prisma.InputJsonValue,
          avgViewDuration: analysis.avgViewDuration,
          avgViewPercentage: analysis.avgViewPercentage,
          ctr: analysis.ctr,
          dropOffPoint: analysis.dropOff
            ? (analysis.dropOff as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          deadZones: analysis.deadZones as unknown as Prisma.InputJsonValue,
          rewatchSpikes: analysis.rewatchSpikes as unknown as Prisma.InputJsonValue,
          aiSuggestion: suggestionsByVideoId.get(analysis.videoId) ?? null,
        } satisfies Prisma.RetentionAnalysisUncheckedCreateInput;

        await prisma.retentionAnalysis.upsert({
          where: { tenantId_youtubeVideoId: { tenantId, youtubeVideoId: analysis.videoId } },
          create: data,
          update: data,
        });
        analyzedCount += 1;
      } catch (err) {
        warnings.push(
          `Failed to save retention analysis for video ${analysis.videoId}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    return NextResponse.json(
      { analyzed: analyzedCount, skippedVideos: videos.length - analyzedCount, warnings },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof YoutubeAnalyticsInsufficientScopeError) {
      warnings.push(
        "Google token lacks YouTube Analytics access — the connecting user needs to reconnect the channel granting full permissions.",
      );
      return NextResponse.json({ skipped: "insufficient_scope", warnings }, { status: 200 });
    }
    // YoutubeQuotaExceededError (Data API quota, from channelRecentVideosByChannelId
    // / videoStats) and AiError (from chatJSON) fall through to the shared
    // 429/502/500 mapping in handlePipelineError, matching every other
    // pipeline route.
    return handlePipelineError(err, "retention");
  }
}
