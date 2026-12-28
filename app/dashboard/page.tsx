import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentTenant } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";

export default async function DashboardOverviewPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    redirect("/onboarding");
  }

  const tenantId = currentTenant.tenant.id;

  const [latestReport, recentBriefs, recentAlerts] = await Promise.all([
    prisma.weeklyReport.findFirst({
      where: { tenantId },
      orderBy: { weekStart: "desc" },
    }),
    prisma.contentBrief.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.alert.findMany({
      where: { tenantId },
      orderBy: { firedAt: "desc" },
      take: 5,
    }),
  ]);

  const reportPayload =
    latestReport?.payload && typeof latestReport.payload === "object"
      ? (latestReport.payload as Record<string, unknown>)
      : null;

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          Here&apos;s what YouTube Agent found for {currentTenant.tenant.name} this week.
        </p>
      </div>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Latest weekly report</h2>
        {latestReport ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <SummaryCard
              label="Week of"
              value={latestReport.weekStart.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            />
            <SummaryCard
              label="Delivered"
              value={latestReport.deliveredAt ? "Yes" : "Pending"}
            />
            <SummaryCard
              label="Highlights"
              value={
                reportPayload && typeof reportPayload.summary === "string"
                  ? reportPayload.summary
                  : "See full report payload"
              }
            />
          </div>
        ) : (
          <EmptyState message="No weekly report has been generated yet. Check back after the next scheduled run." />
        )}
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Recent content briefs</h2>
          <Link href="/dashboard/briefs" className="text-sm font-medium text-blue-600 hover:underline">
            View all
          </Link>
        </div>
        {recentBriefs.length > 0 ? (
          <ul className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {recentBriefs.map((brief) => (
              <li key={brief.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{brief.targetKeyword}</p>
                  <p className="text-xs text-slate-500">{brief.hookConcept}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {brief.status}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState message="No content briefs yet." />
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Recent alerts</h2>
        {recentAlerts.length > 0 ? (
          <ul className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {recentAlerts.map((alert) => (
              <li key={alert.id} className="flex items-center justify-between px-4 py-3">
                <span className="text-sm font-medium text-slate-900">
                  {alert.type.replaceAll("_", " ")}
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    alert.acknowledged
                      ? "bg-slate-100 text-slate-500"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {alert.acknowledged ? "Acknowledged" : "New"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState message="No alerts have fired yet." />
        )}
      </section>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-2 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
      {message}
    </div>
  );
}
