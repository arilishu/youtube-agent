import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import { reportSchema } from "@/lib/validation/agent";
import type { Prisma } from "@/lib/generated/prisma/client";

/**
 * POST /api/agent/tenants/[id]/report
 *
 * Upserts a WeeklyReport for the given tenant, keyed on [tenantId, weekStart].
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
  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { weekStart, payload, deliveredAt } = parsed.data;

  const report = await prisma.weeklyReport.upsert({
    where: { tenantId_weekStart: { tenantId, weekStart } },
    create: {
      tenantId,
      weekStart,
      payload: payload as Prisma.InputJsonValue,
      deliveredAt,
    },
    update: {
      payload: payload as Prisma.InputJsonValue,
      deliveredAt,
    },
  });

  return NextResponse.json({ report }, { status: 200 });
}
