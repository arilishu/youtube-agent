import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import { snapshotsBodySchema } from "@/lib/validation/agent";

/**
 * POST /api/agent/tenants/[id]/snapshots
 *
 * Bulk inserts CompetitorSnapshot rows for the given tenant. Each item in
 * the body is matched to an existing Competitor by youtubeChannelId (scoped
 * to this tenant) rather than by internal competitorId, since n8n only
 * knows the channel identifiers returned by GET /api/agent/tenants.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authError = requireAgentKey(request);
  if (authError) return authError;

  const { id: tenantId } = await params;

  const body = await request.json().catch(() => null);
  const parsed = snapshotsBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const competitors = await prisma.competitor.findMany({
    where: { tenantId },
    select: { id: true, youtubeChannelId: true },
  });
  const competitorIdByChannel = new Map(
    competitors.map((c) => [c.youtubeChannelId, c.id]),
  );

  const unknownChannels = parsed.data
    .map((snapshot) => snapshot.youtubeChannelId)
    .filter((channelId) => !competitorIdByChannel.has(channelId));

  if (unknownChannels.length > 0) {
    return NextResponse.json(
      {
        error: "Some youtubeChannelId values do not match a competitor on this tenant",
        unknownChannels,
      },
      { status: 400 },
    );
  }

  // Upsert on [competitorId, weekStart] so a retried n8n run overwrites the
  // same week's snapshot instead of creating duplicate rows.
  const results = await prisma.$transaction(
    parsed.data.map((snapshot) => {
      const competitorId = competitorIdByChannel.get(snapshot.youtubeChannelId)!;
      const data = {
        competitorId,
        weekStart: snapshot.weekStart,
        subscriberCount: snapshot.subscriberCount,
        subscriberDelta: snapshot.subscriberDelta,
        videosPublishedThisWeek: snapshot.videosPublishedThisWeek,
        avgViews30d: snapshot.avgViews30d,
        topVideoId: snapshot.topVideoId,
        topVideoTitle: snapshot.topVideoTitle,
        topVideoViews: snapshot.topVideoViews,
        topicsCovered: snapshot.topicsCovered,
      };
      return prisma.competitorSnapshot.upsert({
        where: { competitorId_weekStart: { competitorId, weekStart: snapshot.weekStart } },
        create: data,
        update: data,
      });
    }),
  );

  return NextResponse.json({ inserted: results.length }, { status: 201 });
}
