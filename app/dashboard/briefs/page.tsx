import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";

const STATUS_TABS = ["ALL", "PENDING", "IN_PRODUCTION", "PUBLISHED", "ARCHIVED"] as const;

export default async function BriefsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const activeStatus = STATUS_TABS.includes(status as (typeof STATUS_TABS)[number])
    ? (status as (typeof STATUS_TABS)[number])
    : "ALL";

  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    redirect("/onboarding");
  }

  const tenantId = currentTenant.tenant.id;

  const briefs = await prisma.contentBrief.findMany({
    where: {
      tenantId,
      ...(activeStatus !== "ALL" ? { status: activeStatus } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Content briefs</h1>

      <div className="mt-6 flex gap-2 border-b border-slate-200">
        {STATUS_TABS.map((tab) => (
          <Link
            key={tab}
            href={tab === "ALL" ? "/dashboard/briefs" : `/dashboard/briefs?status=${tab}`}
            className={`px-3 py-2 text-sm font-medium ${
              activeStatus === tab
                ? "border-b-2 border-blue-600 text-blue-600"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {tab.replaceAll("_", " ")}
          </Link>
        ))}
      </div>

      {briefs.length > 0 ? (
        <ul className="mt-6 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {briefs.map((brief) => (
            <li key={brief.id}>
              <Link
                href={`/dashboard/briefs/${brief.id}`}
                className="flex items-center justify-between px-4 py-4 hover:bg-slate-50"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{brief.targetKeyword}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Week of{" "}
                    {brief.weekStart.toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}{" "}
                    &middot; Opportunity: {brief.opportunity}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {brief.status.replaceAll("_", " ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-500">
          No content briefs match this filter yet.
        </div>
      )}
    </div>
  );
}
