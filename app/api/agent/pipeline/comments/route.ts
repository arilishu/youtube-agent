import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import {
  commentCategorizationItemSchema,
  commentCategorizationResponseSchema,
  pipelineBodySchema,
} from "@/lib/validation/pipeline";
import { getWeekStart } from "@/lib/week";
import { handlePipelineError } from "@/lib/pipeline-errors";
import { searchVideos, videoComments, videoStats, YoutubeQuotaExceededError } from "@/lib/youtube";
import { chatJSON } from "@/lib/ai";
import type { Prisma } from "@/lib/generated/prisma/client";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_COMMENTS_PER_VIDEO = 100;

interface CandidateVideo {
  videoId: string;
  title: string;
  channelName: string;
}

const EMPTY_COUNTS = { QUESTION: 0, OBJECTION: 0, REQUEST: 0, TESTIMONIAL: 0 };

/**
 * POST /api/agent/pipeline/comments
 *
 * Pulls comments from this week's top competitor videos + a keyword search,
 * categorizes them in one batched AI call, and inserts CommentInsight rows
 * (skipping the GENERAL category entirely).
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
    const weekStart = getWeekStart(parsed.data.weekStart ?? new Date());
    const thirtyDaysAgo = new Date(Date.now() - THIRTY_DAYS_MS);

    // Source 1: top 3 competitor videos this week by topVideoViews.
    const snapshots = await prisma.competitorSnapshot.findMany({
      where: { weekStart, competitor: { tenantId } },
      orderBy: { topVideoViews: "desc" },
      include: { competitor: true },
    });

    const competitorVideos: CandidateVideo[] = [];
    for (const snapshot of snapshots) {
      if (competitorVideos.length >= 3) break;
      if (!snapshot.topVideoId) continue;
      competitorVideos.push({
        videoId: snapshot.topVideoId,
        title: snapshot.topVideoTitle ?? "",
        channelName: snapshot.competitor.channelName,
      });
    }

    // Source 2: top 2 videos (by views) from a keyword search over the last
    // 30 days. searchVideos() doesn't return view counts, so we follow up
    // with a batched videoStats() call to rank the results.
    const targetKeywords = tenant.config?.targetKeywords ?? [];
    const searchCandidates: CandidateVideo[] = [];

    if (targetKeywords.length === 0) {
      warnings.push("No target keywords configured; skipping keyword-search comment source");
    } else {
      try {
        const primaryKeyword = targetKeywords[0]!;
        const results = await searchVideos(primaryKeyword, thirtyDaysAgo, 10);
        const ids = results.map((r) => r.videoId);
        const stats = ids.length > 0 ? await videoStats(ids) : new Map();

        const ranked = results
          .map((r) => ({ ...r, views: stats.get(r.videoId)?.views ?? 0 }))
          .sort((a, b) => b.views - a.views)
          .slice(0, 2);

        for (const video of ranked) {
          searchCandidates.push({
            videoId: video.videoId,
            title: stats.get(video.videoId)?.title ?? video.title,
            channelName: video.channelTitle,
          });
        }
      } catch (err) {
        if (err instanceof YoutubeQuotaExceededError) throw err;
        warnings.push(
          `Keyword search for comments failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const videoPool = [...competitorVideos, ...searchCandidates];
    if (videoPool.length === 0) {
      return NextResponse.json({ ...EMPTY_COUNTS, warnings }, { status: 200 });
    }

    const videoMeta = new Map(videoPool.map((v) => [v.videoId, v]));

    // One commentThreads.list call per video, all independent — fetch in
    // parallel. Quota errors reject the whole Promise.all and propagate;
    // anything else becomes a per-video warning.
    const commentResults = await Promise.all(
      videoPool.map(
        async (video): Promise<{ comments: { videoId: string; text: string }[]; warning?: string }> => {
          try {
            const comments = await videoComments(video.videoId, MAX_COMMENTS_PER_VIDEO);
            return {
              comments: comments.map((c) => ({ videoId: video.videoId, text: c.text })),
            };
          } catch (err) {
            if (err instanceof YoutubeQuotaExceededError) throw err;
            return {
              comments: [],
              warning: `Failed to fetch comments for video ${video.videoId}: ${
                err instanceof Error ? err.message : String(err)
              }`,
            };
          }
        },
      ),
    );

    const allComments: { videoId: string; text: string }[] = [];
    for (const result of commentResults) {
      if (result.warning) warnings.push(result.warning);
      allComments.push(...result.comments);
    }

    if (allComments.length === 0) {
      return NextResponse.json({ ...EMPTY_COUNTS, warnings }, { status: 200 });
    }

    const system =
      "You are an assistant that reads raw YouTube comments for a content team and " +
      "categorizes them so the team can spot patterns. Categories: QUESTION (asking " +
      "something), OBJECTION (pushback/skepticism/criticism), REQUEST (asking for a " +
      "specific video/topic/feature), TESTIMONIAL (positive personal result/story), " +
      "GENERAL (anything else, e.g. generic praise, spam, unrelated chatter). Merge " +
      "near-duplicate comments (same underlying question/request/objection worded " +
      "differently) into a single representative entry and set frequencyCount to the " +
      "number of comments merged into it.";

    const user = JSON.stringify({ comments: allComments });

    const schemaDescription =
      'A JSON object of the shape { "items": [ { "category": "QUESTION"|"OBJECTION"|' +
      '"REQUEST"|"TESTIMONIAL"|"GENERAL", "commentText": string (representative text ' +
      'for the group), "frequencyCount": number, "videoId": string (must be one of the ' +
      "videoId values given in the input) } ] }";

    const aiResult = await chatJSON<unknown>(system, user, schemaDescription);

    const parsedAi = commentCategorizationResponseSchema.safeParse(aiResult);
    if (!parsedAi.success) {
      warnings.push("AI comment categorization response was malformed; skipping insight generation");
      return NextResponse.json({ ...EMPTY_COUNTS, warnings }, { status: 200 });
    }

    const counts: Record<string, number> = { ...EMPTY_COUNTS };
    const rowsToInsert: Prisma.CommentInsightCreateManyInput[] = [];

    for (const rawItem of parsedAi.data.items) {
      const itemResult = commentCategorizationItemSchema.safeParse(rawItem);
      if (!itemResult.success) {
        warnings.push("Skipped a malformed comment categorization item from AI response");
        continue;
      }
      const item = itemResult.data;
      if (item.category === "GENERAL") continue; // spec: skip GENERAL entirely

      const meta = videoMeta.get(item.videoId);
      if (!meta) {
        warnings.push(`AI referenced unknown videoId ${item.videoId}; skipping`);
        continue;
      }

      rowsToInsert.push({
        tenantId,
        weekStart,
        category: item.category,
        commentText: item.commentText,
        videoTitle: meta.title,
        videoUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
        channelName: meta.channelName,
        frequencyCount: item.frequencyCount,
      });
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }

    if (rowsToInsert.length > 0) {
      // Idempotency: n8n may retry this endpoint within the same week, and
      // CommentInsight has no natural unique key to upsert on — so replace
      // this week's rows atomically instead of appending duplicates. The
      // delete only happens when there ARE new rows, so a degraded retry
      // (zero categorized comments) never wipes a previous good run.
      await prisma.$transaction([
        prisma.commentInsight.deleteMany({ where: { tenantId, weekStart } }),
        prisma.commentInsight.createMany({ data: rowsToInsert }),
      ]);
    }

    return NextResponse.json({ ...counts, warnings }, { status: 200 });
  } catch (err) {
    return handlePipelineError(err, "comments");
  }
}
