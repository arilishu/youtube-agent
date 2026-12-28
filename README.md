# YouTube Agent

YouTube Agent is a multi-tenant YouTube growth intelligence platform. Each
tenant configures their industry/niche, target keywords, and competitor
YouTube channels. Separate n8n workflows (exported in `n8n/`) populate the
database weekly with competitor snapshots, content briefs, comment insights,
and reports. This web app is the configuration + results dashboard, plus a
set of API routes n8n calls to write that data.

## Stack

- [Next.js](https://nextjs.org) (App Router) + TypeScript
- [Clerk](https://clerk.com) for authentication
- [Prisma](https://www.prisma.io) ORM + PostgreSQL
- [Tailwind CSS](https://tailwindcss.com) for styling

## Prerequisites

- Node.js 20+
- A PostgreSQL database (local or hosted)
- A Clerk application (for `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY`)

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment template and fill in real values:

   ```bash
   cp .env.example .env
   ```

   | Variable | Description |
   | --- | --- |
   | `DATABASE_URL` | PostgreSQL connection string used by Prisma. |
   | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key. |
   | `CLERK_SECRET_KEY` | Clerk secret key. |
   | `NEXT_PUBLIC_CLERK_SIGN_IN_URL` / `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Point Clerk at this app's own `/sign-in` and `/sign-up` pages instead of the hosted Account Portal. |
   | `AI_GATEWAY_API_KEY` | Vercel AI Gateway key used by the weekly pipeline (`lib/ai.ts`). |
   | `AI_MODEL` | Optional gateway model; defaults to `anthropic/claude-haiku-4.5`. |
   | `YOUTUBE_API_KEY` | YouTube Data API key, used to resolve channel/video metadata. |
   | `AGENT_API_KEY` | Shared secret required in the `X-Agent-Key` header on every `/api/agent/*` request from n8n. |

   Google SSO is configured later directly in the Clerk dashboard — no code
   changes are needed here.

3. Apply the database schema:

   ```bash
   npx prisma migrate dev
   ```

   This also runs `prisma generate`. If you only need to regenerate the
   Prisma client (e.g. after pulling schema changes) without a migration:

   ```bash
   npx prisma generate
   ```

4. Start the dev server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Project structure

- `app/` — routes (App Router). Marketing pages at the root, the dashboard
  under `app/dashboard`, the onboarding wizard under `app/onboarding`, and
  the n8n-facing API under `app/api/agent`.
- `components/` — shared React components, grouped by area (`marketing/`,
  `dashboard/`, `onboarding/`, `ui/`).
- `lib/` — `prisma.ts` (Prisma client singleton), `tenant.ts` (active-tenant
  resolution), `agent-auth.ts` (shared-secret check for the agent API),
  `validation/` (Zod schemas).
- `prisma/schema.prisma` — the multi-tenant data model.

## n8n-facing API contract

All routes below require a valid shared secret in the `X-Agent-Key` header,
matching the `AGENT_API_KEY` environment variable. Requests with a missing or
incorrect header receive `401 Unauthorized`. Request bodies are validated
with Zod; invalid bodies receive `400 Bad Request` with an `issues` array
describing what failed.

| Method & path | Purpose |
| --- | --- |
| `GET /api/agent/tenants` | List tenants with their config and active competitors. This is what n8n iterates over weekly. |
| `POST /api/agent/tenants/[id]/snapshots` | Bulk insert `CompetitorSnapshot` rows. Body is an array; each item is matched to a competitor by `youtubeChannelId` (scoped to the tenant). |
| `POST /api/agent/tenants/[id]/briefs` | Bulk insert `ContentBrief` rows. Body is an array. |
| `POST /api/agent/tenants/[id]/insights` | Bulk insert `CommentInsight` rows. Body is an array. |
| `POST /api/agent/tenants/[id]/report` | Upsert a `WeeklyReport`, keyed on `[tenantId, weekStart]`. Body is a single object. |
| `POST /api/agent/tenants/[id]/alerts` | Insert `Alert` rows. Body may be a single object or an array. |

Example request:

```bash
curl -X POST "https://your-deployment.example.com/api/agent/tenants/<tenantId>/alerts" \
  -H "X-Agent-Key: $AGENT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"type": "CTR_DROP", "payload": {"videoId": "abc123", "delta": -0.4}}'
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js dev server. |
| `npm run build` | Production build. |
| `npm run start` | Run the production build. |
| `npm run lint` | Run ESLint. |
| `npx prisma migrate dev` | Create/apply a migration against your local database. |
| `npx prisma generate` | Regenerate the Prisma client into `lib/generated/prisma`. |
| `npx prisma studio` | Browse the database with Prisma Studio. |

## n8n workflows

`n8n/*.json` are exports of the two workflows that drove this app. To reuse
them, import them into n8n and replace `<AGENT_API_KEY>` with the value from
your `.env`.
