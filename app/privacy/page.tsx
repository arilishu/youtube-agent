import type { Metadata } from "next";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";

export const metadata: Metadata = {
  title: "Privacy Policy — YouTube Agent",
};

export default function PrivacyPage() {
  return (
    <div className="flex flex-1 flex-col">
      <MarketingNav />
      <main className="flex-1">
        <div className="mx-auto max-w-3xl px-6 py-16">
          <h1 className="text-3xl font-bold text-slate-900">Privacy Policy</h1>
          <p className="mt-2 text-sm text-slate-500">Last updated: July 7, 2026</p>

          <div className="prose-content mt-10 space-y-8 text-slate-700">
            <section>
              <h2 className="text-xl font-semibold text-slate-900">1. Introduction</h2>
              <p className="mt-3">
                YouTube Agent (&quot;YouTube Agent,&quot; &quot;we,&quot; &quot;us,&quot;
                or &quot;our&quot;) provides a multi-tenant dashboard that helps YouTube
                creators and teams track competitor channels, mine audience comments,
                and plan content using data retrieved from the YouTube Data API and
                related sources. This Privacy Policy explains what information we
                collect, how we use it, how we protect it, and the choices you have.
                By creating an account or otherwise using YouTube Agent (the
                &quot;Service&quot;), you agree to the practices described here.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                2. Information We Collect
              </h2>
              <p className="mt-3">We collect the following categories of information:</p>
              <ul className="mt-3 list-disc space-y-2 pl-6">
                <li>
                  <strong>Account information.</strong> When you sign in through our
                  authentication provider (Clerk), we receive your name, email
                  address, profile image, and a unique account identifier. If you sign
                  in with Google, this may include basic Google profile information
                  made available to us by Google&apos;s OAuth consent flow.
                </li>
                <li>
                  <strong>Tenant configuration data.</strong> Information you enter to
                  configure your workspace: organization/tenant name, industry, niche
                  description, target keywords, monitored subreddits and Facebook
                  groups, and optional integration credentials such as a Slack webhook
                  URL or Notion API token.
                </li>
                <li>
                  <strong>YouTube channel and video data.</strong> Publicly available
                  data about the competitor channels you configure — channel names,
                  handles, subscriber counts, upload counts, video titles, view
                  counts, and topics covered — retrieved via the YouTube Data API. We
                  also process publicly visible comment text from videos you or your
                  configured competitors publish, in order to generate comment
                  insights (question, objection, request, and testimonial
                  categorization).
                </li>
                <li>
                  <strong>Usage data.</strong> Standard technical data such as IP
                  address, browser type, device information, and log data generated
                  when you use the Service, used for security, debugging, and
                  reliability purposes.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                3. How We Use Google User Data and the YouTube Data API
              </h2>
              <p className="mt-3">
                YouTube Agent uses the YouTube Data API Services to retrieve publicly
                available channel and video metadata for the competitor channels each
                tenant configures. Specifically, we use this data solely to:
              </p>
              <ul className="mt-3 list-disc space-y-2 pl-6">
                <li>
                  Generate weekly competitor snapshots (subscriber counts, subscriber
                  growth, upload cadence, and top-performing videos) displayed on your
                  dashboard.
                </li>
                <li>
                  Generate content briefs and idea feed items derived from public
                  video metadata and keyword signals relevant to your configured
                  niche.
                </li>
                <li>
                  Categorize publicly visible comment text into insight categories
                  (question, objection, request, testimonial, general) to help you
                  understand audience sentiment and content gaps.
                </li>
                <li>
                  Analyze publicly available retention signals for videos you specify,
                  in order to suggest editing and pacing improvements.
                </li>
              </ul>
              <p className="mt-3">
                <strong>Limited Use disclosure.</strong> YouTube Agent&apos;s use and
                transfer of information received from Google APIs will adhere to the{" "}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  className="text-blue-600 underline"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Google API Services User Data Policy
                </a>
                , including the Limited Use requirements. In particular:
              </p>
              <ul className="mt-3 list-disc space-y-2 pl-6">
                <li>
                  We do not use data obtained through Google APIs to serve
                  advertisements, including retargeting, personalized, or interest-
                  based advertising.
                </li>
                <li>
                  We do not sell, rent, or otherwise transfer Google user data to
                  third parties, data brokers, or ad networks.
                </li>
                <li>
                  We do not allow humans to read Google user data unless: (a) we have
                  your affirmative consent for a specific support request, (b) it is
                  necessary for security purposes such as investigating abuse, (c) it
                  is necessary to comply with applicable law, or (d) the data has
                  already been aggregated and anonymized.
                </li>
                <li>
                  We only transfer Google user data to third parties (such as our
                  hosting and database providers) as necessary to operate, maintain,
                  and improve the Service, to comply with applicable law, or as part
                  of a merger, acquisition, or sale of assets after notifying
                  affected users, and always subject to confidentiality obligations
                  consistent with this policy.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                4. Optional Third-Party Integrations
              </h2>
              <p className="mt-3">
                If you choose to connect a Slack webhook or a Notion database, we send
                weekly report summaries to the destination you configure. We do not
                access any other data in your Slack workspace or Notion account beyond
                what is strictly required to deliver the content you configured. You
                can remove these integrations at any time from your tenant settings.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                5. Data Retention and Deletion
              </h2>
              <p className="mt-3">
                We retain tenant configuration data and derived insights for as long
                as your workspace is active, so that historical trends remain
                available on your dashboard. If you close your account, we will
                delete or anonymize your tenant&apos;s data within 90 days, except
                where retention is required for legal, security, or audit purposes.
                You may request earlier deletion by contacting us using the details
                in Section 8.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">6. Data Security</h2>
              <p className="mt-3">
                We use industry-standard safeguards to protect the data we process,
                including encryption in transit (TLS), access controls scoped by
                tenant, and authentication handled by a dedicated identity provider.
                No method of transmission or storage is 100% secure, and we cannot
                guarantee absolute security.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">7. Your Rights</h2>
              <p className="mt-3">
                Depending on your jurisdiction, you may have the right to access,
                correct, export, or delete personal information we hold about you, or
                to object to or restrict certain processing. You can exercise most of
                these rights directly from your tenant settings, or by contacting us
                as described below.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">8. Contact Us</h2>
              <p className="mt-3">
                If you have questions about this Privacy Policy or how we handle your
                data, contact us at{" "}
                <a href="mailto:privacy@youtubeagent.app" className="text-blue-600 underline">
                  privacy@youtubeagent.app
                </a>
                .
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                9. Changes to This Policy
              </h2>
              <p className="mt-3">
                We may update this Privacy Policy from time to time. If we make
                material changes, we will notify you by updating the &quot;Last
                updated&quot; date above and, where appropriate, through additional
                notice within the Service.
              </p>
            </section>
          </div>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
