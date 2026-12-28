"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentTenant } from "@/lib/tenant";
import { normalizeChannelHandle } from "@/lib/validation/onboarding";

export type AddCompetitorFormState = {
  error: string | null;
};

const addCompetitorSchema = z.object({
  input: z.string().min(1, "Enter a channel handle or URL"),
});

export async function addCompetitor(
  _prevState: AddCompetitorFormState,
  formData: FormData,
): Promise<AddCompetitorFormState> {
  const { userId } = await auth();
  if (!userId) {
    return { error: "Not authenticated." };
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    return { error: "No active workspace." };
  }

  const parsed = addCompetitorSchema.safeParse({ input: formData.get("input") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const handle = normalizeChannelHandle(parsed.data.input);

  try {
    await prisma.competitor.create({
      data: {
        tenantId: currentTenant.tenant.id,
        youtubeChannelId: handle,
        channelName: handle,
        channelHandle: handle,
        source: "SEED",
      },
    });
  } catch {
    return { error: "This competitor is already tracked in your workspace." };
  }

  revalidatePath("/dashboard/competitors");
  return { error: null };
}

export async function deactivateCompetitor(competitorId: string) {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Not authenticated.");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    throw new Error("No active workspace.");
  }

  await prisma.competitor.updateMany({
    where: { id: competitorId, tenantId: currentTenant.tenant.id },
    data: { isActive: false },
  });

  revalidatePath("/dashboard/competitors");
}
