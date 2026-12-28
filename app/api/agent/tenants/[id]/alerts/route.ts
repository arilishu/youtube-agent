import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";
import { alertsBodySchema } from "@/lib/validation/agent";
import type { Prisma } from "@/lib/generated/prisma/client";

/**
 * POST /api/agent/tenants/[id]/alerts
 *
 * Inserts one or more Alert rows for the given tenant. Accepts either a
 * single alert object or an array of alert objects.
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
  const parsed = alertsBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const alerts = Array.isArray(parsed.data) ? parsed.data : [parsed.data];

  const result = await prisma.alert.createMany({
    data: alerts.map((alert) => ({
      tenantId,
      type: alert.type,
      payload: alert.payload as Prisma.InputJsonValue,
      firedAt: alert.firedAt,
      acknowledged: alert.acknowledged ?? false,
    })),
  });

  return NextResponse.json({ inserted: result.count }, { status: 201 });
}
