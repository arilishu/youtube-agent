"use server";

import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ACTIVE_TENANT_COOKIE } from "@/lib/tenant";
import { onboardingSchema, normalizeChannelHandle } from "@/lib/validation/onboarding";
import { cookies } from "next/headers";

export type OnboardingFormState = {
  error: string | null;
};

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `${base || "workspace"}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function submitOnboarding(
  _prevState: OnboardingFormState,
  formData: FormData,
): Promise<OnboardingFormState> {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const raw = {
    name: String(formData.get("name") ?? ""),
    industry: String(formData.get("industry") ?? ""),
    niche: String(formData.get("niche") ?? ""),
    targetKeywords: formData.getAll("targetKeywords").map(String),
    competitors: formData.getAll("competitors").map((value) => ({ input: String(value) })),
  };

  const parsed = onboardingSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid form data." };
  }

  const { name, industry, niche, targetKeywords, competitors } = parsed.data;
  const slug = slugify(name);

  const tenant = await prisma.$transaction(async (tx) => {
    const newTenant = await tx.tenant.create({
      data: { name, industry, niche, slug },
    });

    await tx.tenantMember.create({
      data: {
        tenantId: newTenant.id,
        clerkUserId: userId,
        role: "OWNER",
      },
    });

    await tx.tenantConfig.create({
      data: {
        tenantId: newTenant.id,
        targetKeywords,
        subreddits: [],
        facebookGroups: [],
      },
    });

    // We only have a handle/URL at onboarding time, not the canonical YouTube
    // channel ID (that requires a YouTube Data API lookup). We seed
    // youtubeChannelId with the normalized handle as a placeholder; the n8n
    // workflow resolves and can update it to the real channel ID on its
    // first sync.
    await tx.competitor.createMany({
      data: competitors.map(({ input }) => {
        const handle = normalizeChannelHandle(input);
        return {
          tenantId: newTenant.id,
          youtubeChannelId: handle,
          channelName: handle,
          channelHandle: handle,
          source: "SEED" as const,
        };
      }),
      skipDuplicates: true,
    });

    return newTenant;
  });

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_TENANT_COOKIE, tenant.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  redirect("/dashboard");
}
