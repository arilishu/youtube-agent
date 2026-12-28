import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import { pipelineBodySchema } from "@/lib/validation/pipeline";
import { getWeekStart } from "@/lib/week";
import { handlePipelineError } from "@/lib/pipeline-errors";
import { sendSlackMessage } from "@/lib/slack";
import type { Prisma } from "@/lib/generated/prisma/client";

interface CompetitorHighlight {
  competitorName: string;
  subscriberDelta: number;
  subscriberCount: number;
}

interface TopVideoHighlight {
  competitorName: string;
  title: string;
  views: number;
}

interface CommentHighlight {
  commentText: string;
  frequencyCount: number;
  videoTitle: string;
}

interface BriefSummary {
  id: string;
  targetKeyword: string;
  titleOptions: unknown;
  opportunity: string;
}

interface IdeaFeedSummary {
  text: string;
  tag: string;
}

interface RetentionVideoHighlight {
  videoId: string;
  videoTitle: string;
  avgViewPercentage: number;
}

interface RetentionWorstVideo extends RetentionVideoHighlight {
  aiSuggestion: string | null;
}

interface RetentionSummary {
  videosAnalyzed: number;
  averageViewPercentage: number | null;
  worstVideo: RetentionWorstVideo | null;
  alerts: RetentionVideoHighlight[];
}

interface WeeklyReportPayload {
  competitorHighlights: {
    biggestGrowth: CompetitorHighlight | null;
    bestTopVideo: TopVideoHighlight | null;
  };
  topQuestions: CommentHighlight[];
  topObjections: CommentHighlight[];
  briefsSummary: BriefSummary[];
  ideaFeed: IdeaFeedSummary[];
  retention: RetentionSummary;
}

// Videos analyzed below this avgViewPercentage are surfaced as a "Retention
// Alert" in both the payload and the Slack summary.
const RETENTION_ALERT_THRESHOLD = 40;

/**
 * Builds the retention section purely from RetentionAnalysis rows already in
 * the DB for this tenant — the report route never calls the YouTube API
 * itself, that's exclusively app/api/agent/pipeline/retention's job.
 */
async function buildRetentionSummary(tenantId: string): Promise<RetentionSummary> {
  const rows = await prisma.retentionAnalysis.findMany({
    where: { tenantId, avgViewPercentage: { not: null } },
    orderBy: { avgViewPercentage: "asc" },
  });

  if (rows.length === 0) {
    return { videosAnalyzed: 0, averageViewPercentage: null, worstVideo: null, alerts: [] };
  }

  const total = rows.reduce((sum, row) => sum + (row.avgViewPercentage ?? 0), 0);
  const worst = rows[0]!;

  return {
    videosAnalyzed: rows.length,
    averageViewPercentage: Math.round((total / rows.length) * 10) / 10,
    worstVideo: {
      videoId: worst.youtubeVideoId,
      videoTitle: worst.videoTitle,
      avgViewPercentage: worst.avgViewPercentage!,
      aiSuggestion: worst.aiSuggestion,
    },
    alerts: rows
      .filter(
        (row) =>
          row.youtubeVideoId !== worst.youtubeVideoId &&
          (row.avgViewPercentage ?? 100) < RETENTION_ALERT_THRESHOLD,
      )
      .map((row) => ({
        videoId: row.youtubeVideoId,
        videoTitle: row.videoTitle,
        avgViewPercentage: row.avgViewPercentage!,
      })),
  };
}

function buildSlackBlocks(payload: WeeklyReportPayload): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = [
    { type: "header", text: { type: "plain_text", text: "📊 WEEKLY INTEL" } },
  ];

  const { biggestGrowth, bestTopVideo } = payload.competitorHighlights;
  if (biggestGrowth || bestTopVideo) {
    const lines: string[] = [];
    if (biggestGrowth) {
      lines.push(
        `*Biggest subscriber growth:* ${biggestGrowth.competitorName} (${
          biggestGrowth.subscriberDelta >= 0 ? "+" : ""
        }${biggestGrowth.subscriberDelta})`,
      );
    }
    if (bestTopVideo) {
      lines.push(
        `*Best video this week:* "${bestTopVideo.title}" by ${bestTopVideo.competitorName} (${bestTopVideo.views.toLocaleString()} views)`,
      );
    }
    blocks.push({ type: "section", text: { type: "mrkdwn", text: lines.join("\n") } });
  }

  if (payload.topQuestions.length > 0) {
    const text = payload.topQuestions
      .map((q) => `• ${q.commentText} (${q.frequencyCount}x)`)
      .join("\n");
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `*Top Questions*\n${text}` } });
  }

  if (payload.topObjections.length > 0) {
    const text = payload.topObjections
      .map((o) => `• ${o.commentText} (${o.frequencyCount}x)`)
      .join("\n");
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `*Top Objections*\n${text}` } });
  }

  if (payload.briefsSummary.length > 0) {
    const text = payload.briefsSummary
      .map((b) => `• ${b.targetKeyword} — ${b.opportunity}`)
      .join("\n");
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `*Content Briefs*\n${text}` } });
  }

  if (payload.ideaFeed.length > 0) {
    const text = payload.ideaFeed.map((i) => `• [${i.tag}] ${i.text}`).join("\n");
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `*Idea Feed*\n${text}` } });
  }

  if (payload.retention.videosAnalyzed > 0) {
    const lines: string[] = [
      `*Average retention:* ${payload.retention.averageViewPercentage}%  (${payload.retention.videosAnalyzed} videos analyzed)`,
    ];
    if (payload.retention.worstVideo) {
      lines.push(
        `*Needs attention:* "${payload.retention.worstVideo.videoTitle}" — ${payload.retention.worstVideo.avgViewPercentage}% avg. view`,
      );
      if (payload.retention.worstVideo.aiSuggestion) {
        lines.push(`_${payload.retention.worstVideo.aiSuggestion}_`);
      }
    }
    if (payload.retention.alerts.length > 0) {
      const alertLines = payload.retention.alerts
        .map((a) => `• "${a.videoTitle}" — ${a.avgViewPercentage}%`)
        .join("\n");
      lines.push(`*🚨 Retention Alerts (below ${RETENTION_ALERT_THRESHOLD}%)*\n${alertLines}`);
    }
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `*Retention*\n${lines.join("\n")}` } });
  }

  return blocks;
}

/**
 * POST /api/agent/pipeline/report
 *
 * Assembles this week's data into a WeeklyReport payload, upserts it, and
 * optionally delivers a Slack Block Kit summary via the tenant's configured
 * webhook.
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

    const snapshots = await prisma.competitorSnapshot.findMany({
      where: { weekStart, competitor: { tenantId } },
      include: { competitor: true },
    });

    let biggestGrowth: CompetitorHighlight | null = null;
    let bestTopVideo: TopVideoHighlight | null = null;

    for (const s of snapshots) {
      if (!biggestGrowth || s.subscriberDelta > biggestGrowth.subscriberDelta) {
        biggestGrowth = {
          competitorName: s.competitor.channelName,
          subscriberDelta: s.subscriberDelta,
          subscriberCount: s.subscriberCount,
        };
      }
      if (s.topVideoViews != null && (!bestTopVideo || s.topVideoViews > bestTopVideo.views)) {
        bestTopVideo = {
          competitorName: s.competitor.channelName,
          title: s.topVideoTitle ?? "",
          views: s.topVideoViews,
        };
      }
    }

    const [topQuestionRows, topObjectionRows, briefs, ideaFeedItems, retention] = await Promise.all([
      prisma.commentInsight.findMany({
        where: { tenantId, weekStart, category: "QUESTION" },
        orderBy: { frequencyCount: "desc" },
        take: 5,
      }),
      prisma.commentInsight.findMany({
        where: { tenantId, weekStart, category: "OBJECTION" },
        orderBy: { frequencyCount: "desc" },
        take: 3,
      }),
      prisma.contentBrief.findMany({ where: { tenantId, weekStart } }),
      prisma.ideaFeedItem.findMany({ where: { tenantId, weekStart } }),
      // RetentionAnalysis has no weekStart column — it's one upserted row per
      // video, always reflecting the latest analysis — so this reads the
      // tenant's current retention state rather than filtering by week.
      buildRetentionSummary(tenantId),
    ]);

    const payload: WeeklyReportPayload = {
      competitorHighlights: { biggestGrowth, bestTopVideo },
      topQuestions: topQuestionRows.map((q) => ({
        commentText: q.commentText,
        frequencyCount: q.frequencyCount,
        videoTitle: q.videoTitle,
      })),
      topObjections: topObjectionRows.map((o) => ({
        commentText: o.commentText,
        frequencyCount: o.frequencyCount,
        videoTitle: o.videoTitle,
      })),
      briefsSummary: briefs.map((b) => ({
        id: b.id,
        targetKeyword: b.targetKeyword,
        titleOptions: b.titleOptions,
        opportunity: b.opportunity,
      })),
      ideaFeed: ideaFeedItems.map((i) => ({ text: i.text, tag: i.tag })),
      retention,
    };

    const report = await prisma.weeklyReport.upsert({
      where: { tenantId_weekStart: { tenantId, weekStart } },
      create: {
        tenantId,
        weekStart,
        payload: payload as unknown as Prisma.InputJsonValue,
      },
      update: {
        payload: payload as unknown as Prisma.InputJsonValue,
      },
    });

    let slackDelivered = false;
    const slackWebhookUrl = tenant.config?.slackWebhookUrl;

    if (slackWebhookUrl) {
      const result = await sendSlackMessage(slackWebhookUrl, buildSlackBlocks(payload));
      if (result.ok) {
        await prisma.weeklyReport.update({
          where: { id: report.id },
          data: { deliveredAt: new Date() },
        });
        slackDelivered = true;
      } else {
        warnings.push(`Slack delivery failed: ${result.detail}`);
      }
    }

    return NextResponse.json({ reportId: report.id, slackDelivered, warnings }, { status: 200 });
  } catch (err) {
    return handlePipelineError(err, "report");
  }
}
