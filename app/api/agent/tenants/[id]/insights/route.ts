import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import { insightsBodySchema } from "@/lib/validation/agent";

/**
 * POST /api/agent/tenants/[id]/insights
 *
 * Bulk inserts CommentInsight rows for the given tenant.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authError = requireAgentKey(request);
  if (authError) return authError;

  const { id: tenantId } = await params;

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const parsed = insightsBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const result = await prisma.commentInsight.createMany({
    data: parsed.data.map((insight) => ({
      tenantId,
      weekStart: insight.weekStart,
      category: insight.category,
      commentText: insight.commentText,
      videoTitle: insight.videoTitle,
      videoUrl: insight.videoUrl,
      channelName: insight.channelName,
      frequencyCount: insight.frequencyCount,
    })),
  });

  return NextResponse.json({ inserted: result.count }, { status: 201 });
}
