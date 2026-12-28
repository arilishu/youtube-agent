import { z } from "zod";

export const MAX_KEYWORDS = 15;

export const onboardingSchema = z.object({
  name: z.string().min(2, "Workspace name must be at least 2 characters"),
  industry: z.string().min(2, "Industry is required"),
  niche: z.string().min(10, "Please describe your niche in a bit more detail"),
  targetKeywords: z
    .array(z.string().min(1))
    .min(1, "Add at least one target keyword")
    .max(MAX_KEYWORDS, `You can add up to ${MAX_KEYWORDS} keywords`),
  competitors: z
    .array(
      z.object({
        input: z.string().min(1, "Enter a channel handle or URL"),
      }),
    )
    .min(1, "Add at least one competitor channel"),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

// Re-exported from lib/youtube.ts so the whole app shares ONE canonical
// handle/URL parser — onboarding input and pipeline channel resolution must
// never diverge on how a handle is derived.
export { normalizeChannelHandle } from "@/lib/youtube";
