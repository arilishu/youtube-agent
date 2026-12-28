import { z } from "zod";

export const snapshotSchema = z.object({
  youtubeChannelId: z.string().min(1, "youtubeChannelId is required"),
  weekStart: z.coerce.date(),
  subscriberCount: z.number().int().nonnegative(),
  subscriberDelta: z.number().int(),
  videosPublishedThisWeek: z.number().int().nonnegative(),
  avgViews30d: z.number().int().nonnegative(),
  topVideoId: z.string().optional(),
  topVideoTitle: z.string().optional(),
  topVideoViews: z.number().int().nonnegative().optional(),
  topicsCovered: z.array(z.string()).default([]),
});

export const snapshotsBodySchema = z.array(snapshotSchema).min(1);

export const titleOptionSchema = z.object({
  title: z.string().min(1),
  recommended: z.boolean().optional(),
});

export const briefSchema = z.object({
  weekStart: z.coerce.date(),
  titleOptions: z.array(titleOptionSchema).min(1),
  targetKeyword: z.string().min(1),
  secondaryKeywords: z.array(z.string()).default([]),
  searchVolumeSignal: z.unknown().optional(),
  hookConcept: z.string().min(1),
  chapterStructure: z.unknown(),
  thumbnailBrief: z.unknown(),
  comparableVideos: z.unknown(),
  whyNow: z.string().min(1),
  opportunity: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  status: z
    .enum(["PENDING", "IN_PRODUCTION", "PUBLISHED", "ARCHIVED"])
    .default("PENDING"),
});

export const briefsBodySchema = z.array(briefSchema).min(1);

export const insightSchema = z.object({
  weekStart: z.coerce.date(),
  category: z.enum(["QUESTION", "OBJECTION", "REQUEST", "TESTIMONIAL", "GENERAL"]),
  commentText: z.string().min(1),
  videoTitle: z.string().min(1),
  videoUrl: z.string().url(),
  channelName: z.string().min(1),
  frequencyCount: z.number().int().positive().default(1),
});

export const insightsBodySchema = z.array(insightSchema).min(1);

export const reportSchema = z.object({
  weekStart: z.coerce.date(),
  payload: z.unknown(),
  deliveredAt: z.coerce.date().optional(),
});

export const alertSchema = z.object({
  type: z.enum([
    "COMPETITOR_KEYWORD_VIDEO",
    "CTR_DROP",
    "TRENDING_UNCOVERED",
    "COMMENT_GAP_REQUEST",
  ]),
  payload: z.unknown(),
  firedAt: z.coerce.date().optional(),
  acknowledged: z.boolean().optional(),
});

export const alertsBodySchema = z.union([alertSchema, z.array(alertSchema).min(1)]);
