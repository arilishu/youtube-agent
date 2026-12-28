import Link from "next/link";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";

const features = [
  {
    title: "Competitor tracking",
    description:
      "Automated weekly snapshots of your competitors' subscriber growth, upload cadence, and top-performing videos.",
  },
  {
    title: "Comment mining",
    description:
      "Surface the questions, objections, and content requests hiding in your audience's and competitors' comment sections.",
  },
  {
    title: "Content briefs",
    description:
      "Ready-to-shoot briefs with title options, hooks, chapter structure, and thumbnail direction based on real opportunity signals.",
  },
  {
    title: "Retention analytics",
    description:
      "Understand where viewers drop off and get concrete suggestions to improve average view duration on your next upload.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <MarketingNav />
      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-6 py-24 text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-blue-600">
            YouTube Agent
          </p>
          <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            YouTube growth intelligence for teams that publish every week.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-600">
            Configure your niche, target keywords, and competitor channels once.
            YouTube Agent delivers weekly competitor snapshots, content briefs, and
            comment insights straight to your dashboard.
          </p>
          <div className="mt-10 flex justify-center">
            <Link
              href="/dashboard"
              className="rounded-md bg-blue-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
            >
              Sign in to get started
            </Link>
          </div>
        </section>

        <section className="border-t border-slate-200 bg-slate-50 py-20">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-center text-2xl font-semibold text-slate-900">
              Everything you need to plan next week&apos;s uploads
            </h2>
            <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {features.map((feature) => (
                <div
                  key={feature.title}
                  className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <h3 className="text-lg font-semibold text-slate-900">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600">{feature.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
