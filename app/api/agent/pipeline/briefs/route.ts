import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import {
  aiBriefSchema,
  aiBriefsResponseSchema,
  aiIdeaItemSchema,
  pipelineBodySchema,
} from "@/lib/validation/pipeline";
import { getWeekStart } from "@/lib/week";
import { handlePipelineError } from "@/lib/pipeline-errors";
import { chatJSON } from "@/lib/ai";
import type { Prisma } from "@/lib/generated/prisma/client";

const MAX_THUMBNAIL_OVERLAY_WORDS = 3;

/**
 * POST /api/agent/pipeline/briefs
 *
 * Generates 3 content briefs + 10-15 idea feed items from this week's
 * competitor snapshots and comment insights via one batched AI call.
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

    const insights = await prisma.commentInsight.findMany({
      where: { tenantId, weekStart },
      orderBy: { frequencyCount: "desc" },
      take: 15,
    });

    const context = {
      tenant: { industry: tenant.industry, niche: tenant.niche },
      targetKeywords: tenant.config?.targetKeywords ?? [],
      competitorSnapshots: snapshots.map((s) => ({
        competitorName: s.competitor.channelName,
        topVideoTitle: s.topVideoTitle,
        topVideoViews: s.topVideoViews,
        topicsCovered: s.topicsCovered,
      })),
      topCommentInsights: insights.map((i) => ({
        category: i.category,
        commentText: i.commentText,
        frequencyCount: i.frequencyCount,
        videoTitle: i.videoTitle,
      })),
    };

    const system =
      "You are a YouTube content strategist generating a weekly content-brief packet " +
      "for a channel operator, based only on the competitor and audience data provided " +
      "to you. Never invent video titles, channel names, or view counts that are not " +
      "present in the data you were given — comparableVideos must only reference videos " +
      "from competitorSnapshots in the input.";

    const user = JSON.stringify(context);

    const schemaDescription =
      'A JSON object: { "briefs": [ { "titleOptions": [ {"title": string, ' +
      '"recommended": boolean} ] (exactly 3 items, exactly one with recommended: true), ' +
      '"targetKeyword": string, "secondaryKeywords": string[], "hookConcept": string, ' +
      '"chapterStructure": [ {"label": string, "timestamp": string (e.g. "00:00", ' +
      '"02:15")} ] (5 to 8 items), "thumbnailBrief": {"background": string, ' +
      '"textOverlay": string (max 3 words), "expression": string, "prop": string}, ' +
      '"comparableVideos": [ {"title": string, "channelName": string, "views": number} ] ' +
      "(only reference videos from competitorSnapshots given in the input — do not " +
      'hallucinate new ones), "whyNow": string, "opportunity": "LOW"|"MEDIUM"|"HIGH" } ] ' +
      '(exactly 3 briefs), "ideas": [ {"text": string, "tag": "TRENDING"|"HIGH_SEARCH"|' +
      '"GAP_OPPORTUNITY"|"COMMENT_REQUEST"} ] (10 to 15 items) }';

    const aiResult = await chatJSON<unknown>(system, user, schemaDescription);

    const parsedAi = aiBriefsResponseSchema.safeParse(aiResult);
    if (!parsedAi.success) {
      warnings.push("AI briefs/ideas response was malformed at the top level; nothing generated");
      return NextResponse.json({ briefs: 0, ideas: 0, warnings }, { status: 200 });
    }

    const briefsToCreate: Prisma.ContentBriefCreateManyInput[] = [];
    for (const rawBrief of parsedAi.data.briefs) {
      const result = aiBriefSchema.safeParse(rawBrief);
      if (!result.success) {
        warnings.push("Skipped a malformed brief from AI response");
        continue;
      }
      const brief = result.data;

      // Defensive truncation: the AI is asked for a max-3-word thumbnail
      // overlay but isn't guaranteed to comply.
      const words = brief.thumbnailBrief.textOverlay.trim().split(/\s+/);
      const textOverlay =
        words.length > MAX_THUMBNAIL_OVERLAY_WORDS
          ? words.slice(0, MAX_THUMBNAIL_OVERLAY_WORDS).join(" ")
          : brief.thumbnailBrief.textOverlay;

      briefsToCreate.push({
        tenantId,
        weekStart,
        titleOptions: brief.titleOptions as unknown as Prisma.InputJsonValue,
        targetKeyword: brief.targetKeyword,
        secondaryKeywords: brief.secondaryKeywords,
        hookConcept: brief.hookConcept,
        chapterStructure: brief.chapterStructure as unknown as Prisma.InputJsonValue,
        thumbnailBrief: {
          ...brief.thumbnailBrief,
          textOverlay,
        } as unknown as Prisma.InputJsonValue,
        comparableVideos: brief.comparableVideos as unknown as Prisma.InputJsonValue,
        whyNow: brief.whyNow,
        opportunity: brief.opportunity,
      });
    }

    const ideasToCreate: Prisma.IdeaFeedItemCreateManyInput[] = [];
    for (const rawIdea of parsedAi.data.ideas) {
      const result = aiIdeaItemSchema.safeParse(rawIdea);
      if (!result.success) {
        warnings.push("Skipped a malformed idea item from AI response");
        continue;
      }
      ideasToCreate.push({
        tenantId,
        weekStart,
        text: result.data.text,
        tag: result.data.tag,
      });
    }

    let briefsInserted = 0;
    let ideasInserted = 0;

    if (briefsToCreate.length > 0 || ideasToCreate.length > 0) {
      await prisma.$transaction(async (tx) => {
        if (briefsToCreate.length > 0) {
          const res = await tx.contentBrief.createMany({ data: briefsToCreate });
          briefsInserted = res.count;
        }
        if (ideasToCreate.length > 0) {
          const res = await tx.ideaFeedItem.createMany({ data: ideasToCreate });
          ideasInserted = res.count;
        }
      });
    }

    return NextResponse.json({ briefs: briefsInserted, ideas: ideasInserted, warnings }, { status: 200 });
  } catch (err) {
    return handlePipelineError(err, "briefs");
  }
}
