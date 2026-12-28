import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Turbopack chunk filenames are stable across builds while their content
  // changes, and /_next/static is served with an immutable cache header —
  // behind a CDN that combination poisons caches on every deploy. The
  // deployment id is appended as ?dpl= to every asset URL so each deploy
  // gets fresh cache keys. DEPLOY_ID lives in .env and must be bumped on
  // every deploy (deploy.sh does this).
  deploymentId: process.env.DEPLOY_ID,
};

export default nextConfig;
