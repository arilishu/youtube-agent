import { z } from "zod";

/**
 * Zod schemas for the /dashboard/thumbnails server actions
 * (app/dashboard/thumbnails/actions.ts). This is a human-driven
 * tracking/measurement tool, not an auto-publisher — nothing here ever
 * calls a YouTube endpoint that modifies the channel's thumbnails.
 */
export const createThumbnailTestSchema = z.object({
  videoId: z.string().trim().min(1, "Select or enter a video"),
  videoTitle: z.string().trim().min(1, "Enter a video title").max(200),
  variantADescription: z.string().trim().min(1, "Describe variant A").max(500),
  variantBDescription: z.string().trim().min(1, "Describe variant B").max(500),
});

export const thumbnailTestIdSchema = z.object({
  testId: z.string().min(1),
});

export const completeThumbnailTestSchema = z.object({
  testId: z.string().min(1),
  winnerLabel: z.string().min(1).optional(),
});
