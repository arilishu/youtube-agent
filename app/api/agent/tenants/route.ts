import { NextRequest, NextResponse } from "next/server";
import { requireAgentKey } from "@/lib/agent-auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/agent/tenants
 *
 * Lists tenants along with their config and active competitors. This is
 * what the n8n weekly workflow iterates over to know which tenants to
 * process and which competitor channels to fetch.
 *
 * NOTE: the Tenant model has no soft-delete/active flag in this schema, so
 * "active tenants" currently means "all tenants". If tenant suspension is
 * added later, filter on that field here.
 */
export async function GET(request: NextRequest) {
  const authError = requireAgentKey(request);
  if (authError) return authError;

  const tenants = await prisma.tenant.findMany({
    include: {
      config: true,
      competitors: {
        where: { isActive: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ tenants });
}
