"use server";

import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getCurrentTenant, ACTIVE_TENANT_COOKIE } from "@/lib/tenant";
import { tenantConfigSchema, parseListInput } from "@/lib/validation/settings";
import { getGoogleAccessToken } from "@/lib/google-oauth";
import { myChannel, YoutubeInsufficientScopeError } from "@/lib/youtube";

const RECONNECT_MESSAGE =
  "Your Google sign-in doesn't include YouTube access. Sign out and sign back in, granting YouTube permissions when prompted.";

export type SettingsFormState = {
  error: string | null;
  success: boolean;
};

export async function saveTenantConfig(
  _prevState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const { userId } = await auth();
  if (!userId) {
    return { error: "Not authenticated.", success: false };
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    return { error: "No active workspace.", success: false };
  }

  const raw = {
    targetKeywords: parseListInput(String(formData.get("targetKeywords") ?? "")),
    subreddits: parseListInput(String(formData.get("subreddits") ?? "")),
    facebookGroups: parseListInput(String(formData.get("facebookGroups") ?? "")),
    slackWebhookUrl: String(formData.get("slackWebhookUrl") ?? ""),
    notionToken: String(formData.get("notionToken") ?? ""),
    notionDatabaseId: String(formData.get("notionDatabaseId") ?? ""),
  };

  const parsed = tenantConfigSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid form data.", success: false };
  }

  const { targetKeywords, subreddits, facebookGroups, slackWebhookUrl, notionToken, notionDatabaseId } =
    parsed.data;

  // The token input is never pre-filled with the real secret (see
  // TenantSettingsForm), so a blank submission means "keep the existing
  // token" rather than "clear it".
  await prisma.tenantConfig.upsert({
    where: { tenantId: currentTenant.tenant.id },
    create: {
      tenantId: currentTenant.tenant.id,
      targetKeywords,
      subreddits,
      facebookGroups,
      slackWebhookUrl: slackWebhookUrl || null,
      notionToken: notionToken || null,
      notionDatabaseId: notionDatabaseId || null,
    },
    update: {
      targetKeywords,
      subreddits,
      facebookGroups,
      slackWebhookUrl: slackWebhookUrl || null,
      ...(notionToken ? { notionToken } : {}),
      notionDatabaseId: notionDatabaseId || null,
    },
  });

  revalidatePath("/dashboard/settings");
  return { error: null, success: true };
}

export async function switchTenant(tenantId: string) {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Not authenticated.");
  }

  const membership = await prisma.tenantMember.findUnique({
    where: { clerkUserId_tenantId: { clerkUserId: userId, tenantId } },
  });

  if (!membership) {
    throw new Error("You do not belong to that workspace.");
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_TENANT_COOKIE, tenantId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  redirect("/dashboard");
}

export type ConnectYoutubeState = { error: string | null };

/**
 * "Connect my channel": takes no user-supplied input (it's a bare submit
 * button, see components/dashboard/YoutubeChannelCard.tsx), so there is
 * nothing here for zod to validate — same as `deactivateCompetitor` above.
 */
export async function connectYoutubeChannel(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- required by useActionState's (state, payload) signature
  _prevState: ConnectYoutubeState,
): Promise<ConnectYoutubeState> {
  const { userId } = await auth();
  if (!userId) {
    return { error: "Not authenticated." };
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    return { error: "No active workspace." };
  }

  const googleToken = await getGoogleAccessToken(userId);
  if (!googleToken) {
    return { error: RECONNECT_MESSAGE };
  }

  let channel;
  try {
    channel = await myChannel(googleToken.token);
  } catch (err) {
    if (err instanceof YoutubeInsufficientScopeError) {
      return { error: RECONNECT_MESSAGE };
    }
    return { error: "Could not reach YouTube. Try again in a moment." };
  }

  if (!channel) {
    return { error: "No YouTube channel was found on your Google account." };
  }

  const tenantId = currentTenant.tenant.id;
  const youtubeFields = {
    youtubeChannelId: channel.channelId,
    youtubeChannelTitle: channel.title,
    youtubeConnectedByClerkUserId: userId,
    youtubeConnectedAt: new Date(),
  };

  await prisma.tenantConfig.upsert({
    where: { tenantId },
    create: { tenantId, targetKeywords: [], subreddits: [], facebookGroups: [], ...youtubeFields },
    update: youtubeFields,
  });

  revalidatePath("/dashboard/settings");
  return { error: null };
}

export async function disconnectYoutubeChannel(): Promise<void> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Not authenticated.");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    throw new Error("No active workspace.");
  }

  await prisma.tenantConfig.updateMany({
    where: { tenantId: currentTenant.tenant.id },
    data: {
      youtubeChannelId: null,
      youtubeChannelTitle: null,
      youtubeConnectedByClerkUserId: null,
      youtubeConnectedAt: null,
    },
  });

  revalidatePath("/dashboard/settings");
}
