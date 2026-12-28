import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { TenantSettingsForm } from "@/components/dashboard/TenantSettingsForm";
import { TenantSwitcher } from "@/components/dashboard/TenantSwitcher";
import { YoutubeChannelCard } from "@/components/dashboard/YoutubeChannelCard";

export default async function SettingsPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    redirect("/onboarding");
  }

  const tenantId = currentTenant.tenant.id;

  const [config, memberships] = await Promise.all([
    prisma.tenantConfig.findUnique({ where: { tenantId } }),
    prisma.tenantMember.findMany({
      where: { clerkUserId: userId },
      include: { tenant: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure how YouTube Agent researches and reports for {currentTenant.tenant.name}.
        </p>
      </div>

      <TenantSwitcher
        tenants={memberships.map((m) => ({ id: m.tenant.id, name: m.tenant.name }))}
        activeTenantId={tenantId}
      />

      <TenantSettingsForm
        targetKeywords={config?.targetKeywords ?? []}
        subreddits={config?.subreddits ?? []}
        facebookGroups={config?.facebookGroups ?? []}
        slackWebhookUrl={config?.slackWebhookUrl ?? ""}
        hasNotionToken={Boolean(config?.notionToken)}
        notionDatabaseId={config?.notionDatabaseId ?? ""}
      />

      <YoutubeChannelCard
        channelTitle={config?.youtubeChannelTitle ?? null}
        connectedAt={config?.youtubeConnectedAt ? config.youtubeConnectedAt.toISOString() : null}
      />
    </div>
  );
}
