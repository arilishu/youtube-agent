import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { WeekSelector } from "@/components/dashboard/WeekSelector";

const CATEGORY_LABELS: Record<string, string> = {
  QUESTION: "Questions",
  OBJECTION: "Objections",
  REQUEST: "Requests",
  TESTIMONIAL: "Testimonials",
  GENERAL: "General",
};

const CATEGORY_ORDER = ["QUESTION", "OBJECTION", "REQUEST", "TESTIMONIAL", "GENERAL"];

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const { week } = await searchParams;
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    redirect("/onboarding");
  }

  const tenantId = currentTenant.tenant.id;

  const distinctWeeks = await prisma.commentInsight.findMany({
    where: { tenantId },
    distinct: ["weekStart"],
    orderBy: { weekStart: "desc" },
    select: { weekStart: true },
  });

  const weeks = distinctWeeks.map((w) => w.weekStart.toISOString());
  const selectedWeek = week && weeks.includes(week) ? week : weeks[0];

  const insights = selectedWeek
    ? await prisma.commentInsight.findMany({
        where: { tenantId, weekStart: new Date(selectedWeek) },
        orderBy: { frequencyCount: "desc" },
      })
    : [];

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Comment insights</h1>
          <p className="mt-1 text-sm text-slate-500">
            What your audience and competitors&apos; audiences are saying, by category.
          </p>
        </div>
        {weeks.length > 0 && selectedWeek && (
          <WeekSelector weeks={weeks} selectedWeek={selectedWeek} />
        )}
      </div>

      {insights.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-500">
          No comment insights available yet.
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          {CATEGORY_ORDER.map((category) => {
            const items = insights.filter((insight) => insight.category === category);
            if (items.length === 0) return null;

            return (
              <section key={category}>
                <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                  {CATEGORY_LABELS[category]} ({items.length})
                </h2>
                <ul className="mt-3 space-y-3">
                  {items.map((insight) => (
                    <li
                      key={insight.id}
                      className="rounded-lg border border-slate-200 bg-white p-4"
                    >
                      <p className="text-sm text-slate-800">&ldquo;{insight.commentText}&rdquo;</p>
                      <p className="mt-2 text-xs text-slate-500">
                        On{" "}
                        <a
                          href={insight.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline"
                        >
                          {insight.videoTitle}
                        </a>{" "}
                        &middot; {insight.channelName} &middot; seen {insight.frequencyCount}x
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
