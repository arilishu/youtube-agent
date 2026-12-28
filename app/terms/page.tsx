import type { Metadata } from "next";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";

export const metadata: Metadata = {
  title: "Terms of Service — YouTube Agent",
};

export default function TermsPage() {
  return (
    <div className="flex flex-1 flex-col">
      <MarketingNav />
      <main className="flex-1">
        <div className="mx-auto max-w-3xl px-6 py-16">
          <h1 className="text-3xl font-bold text-slate-900">Terms of Service</h1>
          <p className="mt-2 text-sm text-slate-500">Last updated: July 7, 2026</p>

          <div className="mt-10 space-y-8 text-slate-700">
            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                1. Acceptance of Terms
              </h2>
              <p className="mt-3">
                These Terms of Service (&quot;Terms&quot;) govern your access to and
                use of YouTube Agent (the &quot;Service&quot;). By creating an
                account or using the Service, you agree to be bound by these Terms.
                If you are using the Service on behalf of an organization, you
                represent that you have authority to bind that organization.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                2. Description of the Service
              </h2>
              <p className="mt-3">
                YouTube Agent lets each customer (&quot;tenant&quot;) configure an
                industry, niche, target keywords, and a list of competitor YouTube
                channels. Automated workflows periodically populate your workspace
                with competitor snapshots, content briefs, comment insights, alerts,
                and weekly reports. The Service is provided as a dashboard for
                reviewing and acting on this information.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                3. Accounts and Tenants
              </h2>
              <p className="mt-3">
                You must sign in with a valid account to access the dashboard. Each
                account may belong to one or more tenants with a role of Owner,
                Admin, or Member. You are responsible for the accuracy of the
                configuration data you submit and for maintaining the confidentiality
                of your account credentials.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                4. Acceptable Use
              </h2>
              <p className="mt-3">You agree not to:</p>
              <ul className="mt-3 list-disc space-y-2 pl-6">
                <li>Use the Service to violate YouTube&apos;s Terms of Service or the Google API Services User Data Policy.</li>
                <li>Attempt to circumvent tenant isolation or access data belonging to another tenant without authorization.</li>
                <li>Use the Service to harass, defame, or infringe the rights of any third party, including competitor channels you monitor.</li>
                <li>Reverse engineer, resell, or provide unauthorized third-party access to the Service or the n8n-facing API.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                5. Third-Party Data and Services
              </h2>
              <p className="mt-3">
                Competitor snapshots, content briefs, and comment insights are
                derived in part from publicly available YouTube data. YouTube Agent
                does not control, and is not responsible for, the accuracy or
                availability of third-party data sources, including the YouTube Data
                API, Slack, or Notion integrations you may configure.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                6. Intellectual Property
              </h2>
              <p className="mt-3">
                The Service, including its software, design, and underlying
                technology, is owned by YouTube Agent and its licensors. You retain
                ownership of the configuration data and content you submit. You grant
                us a limited license to process that data solely to operate and
                improve the Service for your tenant.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                7. Disclaimers
              </h2>
              <p className="mt-3">
                The Service is provided &quot;as is&quot; without warranties of any
                kind. Content briefs, opportunity scores, and suggestions are
                informational and do not guarantee any specific business outcome,
                view count, or subscriber growth.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                8. Limitation of Liability
              </h2>
              <p className="mt-3">
                To the maximum extent permitted by law, YouTube Agent will not be
                liable for any indirect, incidental, special, or consequential
                damages arising out of or related to your use of the Service.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                9. Termination
              </h2>
              <p className="mt-3">
                You may stop using the Service at any time. We may suspend or
                terminate access to the Service for any tenant that violates these
                Terms or poses a security risk to the platform or other tenants.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">
                10. Changes to These Terms
              </h2>
              <p className="mt-3">
                We may update these Terms from time to time. Continued use of the
                Service after changes take effect constitutes acceptance of the
                updated Terms.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-slate-900">11. Contact</h2>
              <p className="mt-3">
                Questions about these Terms can be sent to{" "}
                <a href="mailto:legal@youtubeagent.app" className="text-blue-600 underline">
                  legal@youtubeagent.app
                </a>
                .
              </p>
            </section>
          </div>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
