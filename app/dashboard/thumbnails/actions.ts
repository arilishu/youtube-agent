"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentTenant } from "@/lib/tenant";
import { getGoogleAccessToken } from "@/lib/google-oauth";
import { videoPerformance, YoutubeAnalyticsInsufficientScopeError } from "@/lib/youtube-analytics";
import { parseVariants, type ThumbnailVariant } from "@/lib/thumbnail-tests";
import {
  createThumbnailTestSchema,
  thumbnailTestIdSchema,
  completeThumbnailTestSchema,
} from "@/lib/validation/thumbnails";
import type { Prisma } from "@/lib/generated/prisma/client";

const RECONNECT_MESSAGE =
  "Your Google sign-in doesn't include YouTube Analytics access. Sign out and sign back in, granting YouTube permissions when prompted.";
// CTR is read over a trailing window ending today, both when a test starts
// and when it completes — this is a snapshot of "how is this video
// performing right now", not a per-variant traffic split (YouTube Analytics
// has no concept of per-thumbnail CTR).
const CTR_WINDOW_DAYS = 28;

export type CreateThumbnailTestState = { error: string | null };
export type ThumbnailActionState = { error: string | null };

/**
 * "Create test": manual/picked video id + two variant descriptions, staged
 * for a human to start manually swapping thumbnails in YouTube Studio. No
 * YouTube call happens here.
 */
export async function createThumbnailTest(
  _prevState: CreateThumbnailTestState,
  formData: FormData,
): Promise<CreateThumbnailTestState> {
  const { userId } = await auth();
  if (!userId) {
    return { error: "Not authenticated." };
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    return { error: "No active workspace." };
  }

  const parsed = createThumbnailTestSchema.safeParse({
    videoId: formData.get("videoId"),
    videoTitle: formData.get("videoTitle"),
    variantADescription: formData.get("variantADescription"),
    variantBDescription: formData.get("variantBDescription"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid form data." };
  }

  const variants: ThumbnailVariant[] = [
    { label: "A", description: parsed.data.variantADescription },
    { label: "B", description: parsed.data.variantBDescription },
  ];

  await prisma.thumbnailTest.create({
    data: {
      tenantId: currentTenant.tenant.id,
      youtubeVideoId: parsed.data.videoId,
      videoTitle: parsed.data.videoTitle,
      variants: variants as unknown as Prisma.InputJsonValue,
      status: "STAGED",
    },
  });

  revalidatePath("/dashboard/thumbnails");
  return { error: null };
}

/**
 * Fetches a fresh video-level CTR reading via the tenant's connected
 * channel, using the connecting member's Google OAuth token — same pattern
 * as app/api/agent/pipeline/retention. Shared by start/complete below.
 */
async function fetchCurrentCtr(
  tenantId: string,
  youtubeVideoId: string,
): Promise<{ ctr: number | null } | { error: string }> {
  const config = await prisma.tenantConfig.findUnique({ where: { tenantId } });
  if (!config?.youtubeConnectedByClerkUserId) {
    return { error: "Connect your YouTube channel in Settings before running thumbnail tests." };
  }

  const googleToken = await getGoogleAccessToken(config.youtubeConnectedByClerkUserId);
  if (!googleToken) {
    return { error: RECONNECT_MESSAGE };
  }

  try {
    const since = new Date(Date.now() - CTR_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const performanceMap = await videoPerformance(googleToken.token, [youtubeVideoId], since);
    return { ctr: performanceMap.get(youtubeVideoId)?.impressionsClickThroughRate ?? null };
  } catch (err) {
    if (err instanceof YoutubeAnalyticsInsufficientScopeError) {
      return { error: RECONNECT_MESSAGE };
    }
    return { error: "Could not reach YouTube Analytics. Try again in a moment." };
  }
}

/**
 * STAGED -> RUNNING: records `startedAt` + a CTR snapshot per variant. This
 * only reads Analytics data — it never touches the video's actual
 * thumbnail; the human does that swap manually in YouTube Studio.
 */
export async function startThumbnailTest(testId: string): Promise<ThumbnailActionState> {
  const { userId } = await auth();
  if (!userId) {
    return { error: "Not authenticated." };
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    return { error: "No active workspace." };
  }

  const parsedId = thumbnailTestIdSchema.safeParse({ testId });
  if (!parsedId.success) {
    return { error: "Invalid test." };
  }

  const tenantId = currentTenant.tenant.id;
  const test = await prisma.thumbnailTest.findFirst({
    where: { id: parsedId.data.testId, tenantId },
  });
  if (!test) {
    return { error: "Test not found." };
  }
  if (test.status !== "STAGED") {
    return { error: "Only staged tests can be started." };
  }

  const ctrResult = await fetchCurrentCtr(tenantId, test.youtubeVideoId);
  if ("error" in ctrResult) {
    return { error: ctrResult.error };
  }

  const now = new Date();
  const variants: ThumbnailVariant[] = parseVariants(test.variants).map((variant) => ({
    ...variant,
    startedAt: now.toISOString(),
    ctrSnapshot: ctrResult.ctr,
  }));

  await prisma.thumbnailTest.update({
    where: { id: test.id },
    data: {
      status: "RUNNING",
      startedAt: now,
      variants: variants as unknown as Prisma.InputJsonValue,
    },
  });

  revalidatePath("/dashboard/thumbnails");
  return { error: null };
}

/**
 * RUNNING -> COMPLETE: records an end-of-test CTR snapshot, computes
 * `ctrDeltaPct` per variant, and sets the winner — either the caller's pick
 * (`winnerLabel`) or, when omitted, the variant with the highest CTR delta.
 */
export async function completeThumbnailTest(
  testId: string,
  winnerLabel?: string,
): Promise<ThumbnailActionState> {
  const { userId } = await auth();
  if (!userId) {
    return { error: "Not authenticated." };
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    return { error: "No active workspace." };
  }

  const parsed = completeThumbnailTestSchema.safeParse({ testId, winnerLabel });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const tenantId = currentTenant.tenant.id;
  const test = await prisma.thumbnailTest.findFirst({
    where: { id: parsed.data.testId, tenantId },
  });
  if (!test) {
    return { error: "Test not found." };
  }
  if (test.status !== "RUNNING") {
    return { error: "Only running tests can be completed." };
  }

  const ctrResult = await fetchCurrentCtr(tenantId, test.youtubeVideoId);
  if ("error" in ctrResult) {
    return { error: ctrResult.error };
  }

  const endCtr = ctrResult.ctr;
  const variants: ThumbnailVariant[] = parseVariants(test.variants).map((variant) => {
    const ctrDeltaPct =
      endCtr != null && variant.ctrSnapshot != null
        ? Math.round((endCtr - variant.ctrSnapshot) * 1000) / 10
        : null;
    return { ...variant, endCtrSnapshot: endCtr, ctrDeltaPct };
  });

  let winner = parsed.data.winnerLabel ?? null;
  if (!winner) {
    let best: ThumbnailVariant | null = null;
    for (const variant of variants) {
      if (variant.ctrDeltaPct == null) continue;
      if (!best || best.ctrDeltaPct == null || variant.ctrDeltaPct > best.ctrDeltaPct) {
        best = variant;
      }
    }
    winner = best?.label ?? null;
  }

  const winningVariant = variants.find((variant) => variant.label === winner);

  await prisma.thumbnailTest.update({
    where: { id: test.id },
    data: {
      status: "COMPLETE",
      completedAt: new Date(),
      winner,
      ctrDelta: winningVariant?.ctrDeltaPct ?? null,
      variants: variants as unknown as Prisma.InputJsonValue,
    },
  });

  revalidatePath("/dashboard/thumbnails");
  return { error: null };
}
