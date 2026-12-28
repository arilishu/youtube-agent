import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import { briefsBodySchema } from "@/lib/validation/agent";
import type { Prisma } from "@/lib/generated/prisma/client";

/**
 * POST /api/agent/tenants/[id]/briefs
 *
 * Inserts ContentBrief rows for the given tenant.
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
  const parsed = briefsBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const result = await prisma.contentBrief.createMany({
    data: parsed.data.map((brief) => ({
      tenantId,
      weekStart: brief.weekStart,
      titleOptions: brief.titleOptions as unknown as Prisma.InputJsonValue,
      targetKeyword: brief.targetKeyword,
      secondaryKeywords: brief.secondaryKeywords,
      searchVolumeSignal: brief.searchVolumeSignal as Prisma.InputJsonValue | undefined,
      hookConcept: brief.hookConcept,
      chapterStructure: brief.chapterStructure as Prisma.InputJsonValue,
      thumbnailBrief: brief.thumbnailBrief as Prisma.InputJsonValue,
      comparableVideos: brief.comparableVideos as Prisma.InputJsonValue,
      whyNow: brief.whyNow,
      opportunity: brief.opportunity,
      status: brief.status,
    })),
  });

  return NextResponse.json({ inserted: result.count }, { status: 201 });
}
