/**
 * Week-start computation for the weekly intelligence pipeline.
 *
 * There is no date-math dependency in this codebase (no date-fns/dayjs), so
 * this does plain UTC Date arithmetic. "Week start" is defined as Monday
 * 00:00:00.000 UTC of the ISO week containing `date`.
 */
export function getWeekStart(date: Date = new Date()): Date {
  // Normalize to UTC midnight first so the day-of-week math below isn't
  // affected by the time-of-day component.
  const utcMidnight = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );

  // getUTCDay(): 0 = Sunday, 1 = Monday, ..., 6 = Saturday. ISO weeks start
  // on Monday, so Sunday needs to roll back 6 days instead of forward.
  const dayOfWeek = utcMidnight.getUTCDay();
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

  utcMidnight.setUTCDate(utcMidnight.getUTCDate() - daysSinceMonday);
  return utcMidnight;
}
