import { z } from "zod";

// TODO: the category/opportunity/tag enum literals here duplicate the ones
// in lib/validation/agent.ts (which validates the legacy push-style agent
// routes). Consolidate both files onto shared enum constants when the
// legacy routes are next touched.

/**
 * Shared request body for all /api/agent/pipeline/* routes — each is
 * triggered per-tenant by the n8n weekly workflow.
 *
 * `weekStart` is optional: n8n computes the week anchor ONCE per run and
 * passes the same value to every pipeline call, so a run that spans the
 * Sunday->Monday UTC boundary cannot split its data across two weeks.
 * When omitted, each route falls back to getWeekStart() of "now". Any
 * provided date is normalized through getWeekStart() so snapshot/report
 * compound keys always land on a Monday 00:00 UTC boundary.
 */
export const pipelineBodySchema = z.object({
  tenantId: z.string().min(1),
  weekStart: z.coerce.date().optional(),
});

// ---------------------------------------------------------------------------
// Comment categorization (AI response shape for /api/agent/pipeline/comments)
// ---------------------------------------------------------------------------

/**
 * The AI is asked to return a top-level JSON *object* (not a bare array)
 * because the Vercel AI Gateway's `response_format: { type: "json_object" }`
 * mode (OpenAI-compatible) requires the top-level value to be an object.
 * Individual items are validated separately so a single malformed entry
 * doesn't invalidate the whole batch.
 */
export const commentCategorizationItemSchema = z.object({
  category: z.enum(["QUESTION", "OBJECTION", "REQUEST", "TESTIMONIAL", "GENERAL"]),
  commentText: z.string().min(1),
  frequencyCount: z.number().int().positive().default(1),
  videoId: z.string().min(1),
});

export const commentCategorizationResponseSchema = z.object({
  items: z.array(z.unknown()),
});

// ---------------------------------------------------------------------------
// Content briefs + idea feed (AI response shape for /api/agent/pipeline/briefs)
// ---------------------------------------------------------------------------

export const briefTitleOptionSchema = z.object({
  title: z.string().min(1),
  recommended: z.boolean(),
});

/**
 * chapterStructure shape: a simple ordered list of { label, timestamp }
 * pairs (timestamp as a display string like "00:00" or "02:15" rather than
 * raw seconds) — this is the most natural shape to paste directly into a
 * YouTube description as chapter markers.
 */
export const briefChapterSchema = z.object({
  label: z.string().min(1),
  timestamp: z.string().min(1),
});

export const briefThumbnailSchema = z.object({
  background: z.string().min(1),
  textOverlay: z.string().min(1),
  expression: z.string().min(1),
  prop: z.string().min(1),
});

/**
 * comparableVideos shape: { title, channelName, views } — deliberately just
 * the fields we actually feed the AI from real CompetitorSnapshot data, no
 * videoId/url, so there's nothing for the AI to hallucinate a link for.
 */
export const briefComparableVideoSchema = z.object({
  title: z.string().min(1),
  channelName: z.string().min(1),
  views: z.number().int().nonnegative(),
});

export const aiBriefSchema = z.object({
  titleOptions: z
    .array(briefTitleOptionSchema)
    .length(3)
    .refine((options) => options.filter((option) => option.recommended).length === 1, {
      message: "Exactly one titleOption must have recommended: true",
    }),
  targetKeyword: z.string().min(1),
  secondaryKeywords: z.array(z.string()).default([]),
  hookConcept: z.string().min(1),
  chapterStructure: z.array(briefChapterSchema).min(5).max(8),
  thumbnailBrief: briefThumbnailSchema,
  comparableVideos: z.array(briefComparableVideoSchema),
  whyNow: z.string().min(1),
  opportunity: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
});

export const aiIdeaItemSchema = z.object({
  text: z.string().min(1),
  tag: z.enum(["TRENDING", "HIGH_SEARCH", "GAP_OPPORTUNITY", "COMMENT_REQUEST"]),
});

export const aiBriefsResponseSchema = z.object({
  briefs: z.array(z.unknown()),
  ideas: z.array(z.unknown()),
});

// ---------------------------------------------------------------------------
// Retention suggestions (AI response shape for /api/agent/pipeline/retention)
// ---------------------------------------------------------------------------

/**
 * One suggestion per analyzed video, from the single batched AI call the
 * retention pipeline makes for the whole run (never one call per video).
 */
export const retentionSuggestionItemSchema = z.object({
  videoId: z.string().min(1),
  suggestion: z.string().min(1),
});

export const retentionAiResponseSchema = z.object({
  suggestions: z.array(z.unknown()),
});
