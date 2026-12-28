/**
 * Shared shape + parsing for `ThumbnailTest.variants` (a Prisma `Json`
 * column — see prisma/schema.prisma) used by both the dashboard page and its
 * server actions (app/dashboard/thumbnails).
 *
 * `startedAt`/`ctrSnapshot` are written together when a test moves
 * STAGED -> RUNNING; `endCtrSnapshot`/`ctrDeltaPct` are written together when
 * it moves RUNNING -> COMPLETE. Note the YouTube Analytics API only reports
 * CTR per *video*, not per thumbnail image — since this tool never swaps
 * thumbnails itself (a human does that manually in YouTube Studio), the same
 * video-level CTR reading is recorded against every variant at each step;
 * `ctrDeltaPct` is therefore identical across variants unless a human
 * overrides the winner pick.
 */
export interface ThumbnailVariant {
  label: string;
  description: string;
  startedAt?: string | null;
  ctrSnapshot?: number | null;
  endCtrSnapshot?: number | null;
  ctrDeltaPct?: number | null;
}

/** Defensively parses a Prisma `JsonValue` into `ThumbnailVariant[]`, dropping anything malformed. */
export function parseVariants(value: unknown): ThumbnailVariant[] {
  if (!Array.isArray(value)) return [];

  const result: ThumbnailVariant[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.label !== "string" || typeof raw.description !== "string") continue;

    result.push({
      label: raw.label,
      description: raw.description,
      startedAt: typeof raw.startedAt === "string" ? raw.startedAt : null,
      ctrSnapshot: typeof raw.ctrSnapshot === "number" ? raw.ctrSnapshot : null,
      endCtrSnapshot: typeof raw.endCtrSnapshot === "number" ? raw.endCtrSnapshot : null,
      ctrDeltaPct: typeof raw.ctrDeltaPct === "number" ? raw.ctrDeltaPct : null,
    });
  }
  return result;
}
