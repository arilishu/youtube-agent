import { z } from "zod";

export const tenantConfigSchema = z.object({
  targetKeywords: z.array(z.string().min(1)).max(15),
  subreddits: z.array(z.string().min(1)).default([]),
  facebookGroups: z.array(z.string().min(1)).default([]),
  slackWebhookUrl: z
    .string()
    .url("Enter a valid URL")
    .optional()
    .or(z.literal("")),
  notionToken: z.string().optional().or(z.literal("")),
  notionDatabaseId: z.string().optional().or(z.literal("")),
});

export type TenantConfigInput = z.infer<typeof tenantConfigSchema>;

/** Splits a newline/comma separated textarea value into a clean string array. */
export function parseListInput(raw: string): string[] {
  return raw
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}
