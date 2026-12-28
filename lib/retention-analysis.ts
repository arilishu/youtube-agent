/**
 * Pure signal-detection over a YouTube Analytics retention curve — no I/O,
 * used by app/api/agent/pipeline/retention to derive the per-video
 * drop-off/dead-zone/rewatch-spike data that gets stored on
 * RetentionAnalysis and fed to the single batched AI suggestion call.
 */
import type { RetentionCurvePoint } from "@/lib/youtube-analytics";

const DROP_OFF_WINDOW_MIN_RATIO = 0.05;
const DROP_OFF_WINDOW_MAX_RATIO = 0.9;
const DEAD_ZONE_ELAPSED_WINDOW = 0.1;
const DEAD_ZONE_MIN_DROP_RATIO = 0.15;
// Rewatch spikes smaller than this are almost certainly measurement noise
// rather than an actual audience rewatch — YouTube's own bucketed ratios
// jitter by a point or two between adjacent buckets even on a flat/declining
// segment.
const REWATCH_SPIKE_MIN_INCREASE_RATIO = 0.01;

export interface DropOffPoint {
  elapsedVideoTimeRatio: number;
  approxTimestampSeconds: number;
  fromAudienceWatchRatio: number;
  toAudienceWatchRatio: number;
}

export interface DeadZone {
  startElapsedRatio: number;
  endElapsedRatio: number;
  approxStartTimestampSeconds: number;
  approxEndTimestampSeconds: number;
  dropPercentagePoints: number;
}

export interface RewatchSpike {
  startElapsedRatio: number;
  endElapsedRatio: number;
  approxStartTimestampSeconds: number;
  approxEndTimestampSeconds: number;
  increasePercentagePoints: number;
}

/** Parses a YouTube `contentDetails.duration` ISO 8601 value (e.g. "PT4M13S") into seconds. */
export function parseIso8601Duration(duration: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration);
  if (!match) return 0;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return hours * 3600 + minutes * 60 + seconds;
}

/** Formats a second count as "m:ss" or "h:mm:ss", for suggestion text like "Drop-off at 4:22". */
export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const paddedSeconds = String(secs).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSeconds}`;
  }
  return `${minutes}:${paddedSeconds}`;
}

function sortByElapsed(curve: RetentionCurvePoint[]): RetentionCurvePoint[] {
  return [...curve].sort((a, b) => a.elapsedVideoTimeRatio - b.elapsedVideoTimeRatio);
}

/**
 * Finds the single largest negative slope in audienceWatchRatio strictly
 * between 5% and 90% elapsed (excluding the intro and outro, where sharp
 * moves are expected/uninteresting) — the one point creators most want to
 * know about.
 */
export function findBiggestDropOff(
  curve: RetentionCurvePoint[],
  durationSeconds: number,
): DropOffPoint | null {
  const windowed = sortByElapsed(curve).filter(
    (point) =>
      point.elapsedVideoTimeRatio > DROP_OFF_WINDOW_MIN_RATIO &&
      point.elapsedVideoTimeRatio < DROP_OFF_WINDOW_MAX_RATIO,
  );

  let biggest: DropOffPoint | null = null;
  let steepestSlope = 0;

  for (let i = 1; i < windowed.length; i++) {
    const prev = windowed[i - 1]!;
    const curr = windowed[i]!;
    const elapsedDelta = curr.elapsedVideoTimeRatio - prev.elapsedVideoTimeRatio;
    if (elapsedDelta <= 0) continue;

    const slope = (curr.audienceWatchRatio - prev.audienceWatchRatio) / elapsedDelta;
    if (slope < steepestSlope) {
      steepestSlope = slope;
      biggest = {
        elapsedVideoTimeRatio: curr.elapsedVideoTimeRatio,
        approxTimestampSeconds: Math.round(curr.elapsedVideoTimeRatio * durationSeconds),
        fromAudienceWatchRatio: prev.audienceWatchRatio,
        toAudienceWatchRatio: curr.audienceWatchRatio,
      };
    }
  }

  return biggest;
}

/**
 * Finds windows where audienceWatchRatio drops by more than 15 percentage
 * points within a 10%-elapsed span — i.e. a segment viewers bail on in a
 * concentrated burst, not just gradual attrition.
 */
export function findDeadZones(curve: RetentionCurvePoint[], durationSeconds: number): DeadZone[] {
  const sorted = sortByElapsed(curve);
  const zones: DeadZone[] = [];

  let i = 0;
  while (i < sorted.length - 1) {
    const start = sorted[i]!;
    let j = i + 1;
    while (
      j < sorted.length - 1 &&
      sorted[j]!.elapsedVideoTimeRatio - start.elapsedVideoTimeRatio < DEAD_ZONE_ELAPSED_WINDOW
    ) {
      j++;
    }

    const end = sorted[j]!;
    const dropRatio = start.audienceWatchRatio - end.audienceWatchRatio;
    if (dropRatio > DEAD_ZONE_MIN_DROP_RATIO) {
      zones.push({
        startElapsedRatio: start.elapsedVideoTimeRatio,
        endElapsedRatio: end.elapsedVideoTimeRatio,
        approxStartTimestampSeconds: Math.round(start.elapsedVideoTimeRatio * durationSeconds),
        approxEndTimestampSeconds: Math.round(end.elapsedVideoTimeRatio * durationSeconds),
        dropPercentagePoints: Math.round(dropRatio * 1000) / 10,
      });
      i = j; // skip past this zone instead of re-reporting overlapping sub-windows
    } else {
      i++;
    }
  }

  return zones;
}

/**
 * Finds elapsed windows where audienceWatchRatio increases instead of
 * decreasing — retention should only ever fall or hold flat, so a rise
 * means viewers are rewinding/rewatching that segment. Adjacent increasing
 * points are merged into a single window per spike.
 */
export function findRewatchSpikes(
  curve: RetentionCurvePoint[],
  durationSeconds: number,
): RewatchSpike[] {
  const sorted = sortByElapsed(curve);
  const spikes: RewatchSpike[] = [];

  let runStart: RetentionCurvePoint | null = null;
  let prev: RetentionCurvePoint | null = null;

  const flushRun = (end: RetentionCurvePoint) => {
    if (!runStart) return;
    const increase = end.audienceWatchRatio - runStart.audienceWatchRatio;
    if (increase >= REWATCH_SPIKE_MIN_INCREASE_RATIO) {
      spikes.push({
        startElapsedRatio: runStart.elapsedVideoTimeRatio,
        endElapsedRatio: end.elapsedVideoTimeRatio,
        approxStartTimestampSeconds: Math.round(runStart.elapsedVideoTimeRatio * durationSeconds),
        approxEndTimestampSeconds: Math.round(end.elapsedVideoTimeRatio * durationSeconds),
        increasePercentagePoints: Math.round(increase * 1000) / 10,
      });
    }
    runStart = null;
  };

  for (const point of sorted) {
    if (prev && point.audienceWatchRatio > prev.audienceWatchRatio) {
      if (!runStart) runStart = prev;
    } else if (prev) {
      flushRun(prev);
    }
    prev = point;
  }
  if (prev) flushRun(prev);

  return spikes;
}
