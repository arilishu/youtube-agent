import { auth } from "@clerk/nextjs/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentTenant } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { BriefStatusSelect } from "@/components/dashboard/BriefStatusSelect";

type TitleOption = { title: string; recommended?: boolean };

export default async function BriefDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    redirect("/onboarding");
  }

  const brief = await prisma.contentBrief.findFirst({
    where: { id, tenantId: currentTenant.tenant.id },
    include: { feedback: true },
  });

  if (!brief) {
    notFound();
  }

  const titleOptions = Array.isArray(brief.titleOptions)
    ? (brief.titleOptions as unknown as TitleOption[])
    : [];

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/briefs" className="text-sm text-blue-600 hover:underline">
        &larr; Back to briefs
      </Link>

      <div className="mt-4 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{brief.targetKeyword}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Week of{" "}
            {brief.weekStart.toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
            })}{" "}
            &middot; Opportunity: {brief.opportunity}
          </p>
        </div>
        <BriefStatusSelect briefId={brief.id} status={brief.status} />
      </div>

      <div className="mt-8 space-y-8">
        <Section title="Title options">
          <ul className="space-y-2">
            {titleOptions.map((option, index) => (
              <li
                key={index}
                className={`rounded-md border px-4 py-3 text-sm ${
                  option.recommended
                    ? "border-blue-300 bg-blue-50 text-blue-900"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                {option.title}
                {option.recommended && (
                  <span className="ml-2 text-xs font-semibold uppercase text-blue-600">
                    Recommended
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Secondary keywords">
          <div className="flex flex-wrap gap-2">
            {brief.secondaryKeywords.map((keyword) => (
              <span
                key={keyword}
                className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600"
              >
                {keyword}
              </span>
            ))}
          </div>
        </Section>

        <Section title="Hook concept">
          <p className="text-sm text-slate-700">{brief.hookConcept}</p>
        </Section>

        <Section title="Why now">
          <p className="text-sm text-slate-700">{brief.whyNow}</p>
        </Section>

        <Section title="Chapter structure">
          <JsonBlock value={brief.chapterStructure} />
        </Section>

        <Section title="Thumbnail brief">
          <JsonBlock value={brief.thumbnailBrief} />
        </Section>

        <Section title="Comparable videos">
          <JsonBlock value={brief.comparableVideos} />
        </Section>

        {brief.searchVolumeSignal !== null && (
          <Section title="Search volume signal">
            <JsonBlock value={brief.searchVolumeSignal} />
          </Section>
        )}

        {brief.feedback && (
          <Section title="Feedback">
            <dl className="grid grid-cols-2 gap-4 text-sm text-slate-700 sm:grid-cols-3">
              <Field label="Implemented" value={brief.feedback.implemented ?? "—"} />
              <Field label="CTR" value={brief.feedback.ctr?.toString() ?? "—"} />
              <Field label="Views (7d)" value={brief.feedback.views7d?.toString() ?? "—"} />
              <Field label="Views (30d)" value={brief.feedback.views30d?.toString() ?? "—"} />
              <Field
                label="Retention rate"
                value={brief.feedback.retentionRate?.toString() ?? "—"}
              />
            </dl>
          </Section>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase text-slate-400">{label}</dt>
      <dd className="mt-1 font-medium text-slate-900">{value}</dd>
    </div>
  );
}

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="overflow-x-auto rounded-md bg-slate-900 p-4 text-xs text-slate-100">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
