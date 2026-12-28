"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentTenant } from "@/lib/tenant";

const VALID_STATUSES = ["PENDING", "IN_PRODUCTION", "PUBLISHED", "ARCHIVED"] as const;

export async function updateBriefStatus(briefId: string, status: string) {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Not authenticated.");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    throw new Error("No active workspace.");
  }

  if (!VALID_STATUSES.includes(status as (typeof VALID_STATUSES)[number])) {
    throw new Error("Invalid status.");
  }

  // Scope the update by tenantId too, so a brief ID from another tenant can
  // never be updated through this action.
  await prisma.contentBrief.updateMany({
    where: { id: briefId, tenantId: currentTenant.tenant.id },
    data: { status: status as (typeof VALID_STATUSES)[number] },
  });

  revalidatePath("/dashboard/briefs");
  revalidatePath(`/dashboard/briefs/${briefId}`);
}
