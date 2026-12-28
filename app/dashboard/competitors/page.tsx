import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { AddCompetitorForm } from "@/components/dashboard/AddCompetitorForm";
import { DeactivateCompetitorButton } from "@/components/dashboard/DeactivateCompetitorButton";

export default async function CompetitorsPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    redirect("/onboarding");
  }

  const tenantId = currentTenant.tenant.id;

  const competitors = await prisma.competitor.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    include: {
      snapshots: {
        orderBy: { weekStart: "desc" },
        take: 1,
      },
    },
  });

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Competitors</h1>
      <p className="mt-1 text-sm text-slate-500">
        Channels YouTube Agent tracks for weekly snapshots.
      </p>

      <div className="mt-6 rounded-lg border border-slate-200 bg-white p-5">
        <AddCompetitorForm />
      </div>

      <div className="mt-6 overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Channel</th>
              <th className="px-4 py-3">Subscribers</th>
              <th className="px-4 py-3">Δ this week</th>
              <th className="px-4 py-3">Videos this week</th>
              <th className="px-4 py-3">Avg views (30d)</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {competitors.map((competitor) => {
              const latest = competitor.snapshots[0];
              return (
                <tr key={competitor.id} className={competitor.isActive ? "" : "opacity-50"}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{competitor.channelName}</p>
                    {competitor.channelHandle && (
                      <p className="text-xs text-slate-400">{competitor.channelHandle}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {latest ? latest.subscriberCount.toLocaleString("en-US") : "—"}
                  </td>
                  <td className="px-4 py-3">
                    {latest ? (
                      <span className={latest.subscriberDelta >= 0 ? "text-green-600" : "text-red-600"}>
                        {latest.subscriberDelta >= 0 ? "+" : ""}
                        {latest.subscriberDelta.toLocaleString("en-US")}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3">{latest ? latest.videosPublishedThisWeek : "—"}</td>
                  <td className="px-4 py-3">
                    {latest ? latest.avgViews30d.toLocaleString("en-US") : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        competitor.isActive
                          ? "bg-green-50 text-green-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {competitor.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {competitor.isActive && (
                      <DeactivateCompetitorButton competitorId={competitor.id} />
                    )}
                  </td>
                </tr>
              );
            })}
            {competitors.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                  No competitors tracked yet. Add one above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
