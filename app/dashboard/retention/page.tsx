import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { RetentionVideoCard } from "@/components/dashboard/RetentionVideoCard";
import type { RetentionCurvePoint } from "@/lib/youtube-analytics";

export default async function RetentionPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    redirect("/onboarding");
  }

  const analyses = await prisma.retentionAnalysis.findMany({
    where: { tenantId: currentTenant.tenant.id },
    orderBy: { analyzedAt: "desc" },
  });

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Retention</h1>
      <p className="mt-1 text-sm text-slate-500">
        Audience retention and click-through data for your connected channel&apos;s recent videos.
      </p>

      {analyses.length > 0 ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {analyses.map((analysis) => (
            <RetentionVideoCard
              key={analysis.id}
              videoTitle={analysis.videoTitle}
              avgViewPercentage={analysis.avgViewPercentage}
              ctr={analysis.ctr}
              curve={
                Array.isArray(analysis.retentionCurve)
                  ? (analysis.retentionCurve as unknown as RetentionCurvePoint[])
                  : []
              }
              aiSuggestion={analysis.aiSuggestion}
              analyzedAt={analysis.analyzedAt.toISOString()}
            />
          ))}
        </div>
      ) : (
        <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
          No retention analyses yet. They appear here after the weekly retention pipeline runs for
          your connected channel.
        </div>
      )}
    </div>
  );
}
