import { localDateString } from "./dates";

export type ActivityCounts = Record<string, number>;
export type ActivityPeriod = "last-year" | number;

export function activityPeriodRange(period: ActivityPeriod, today: Date) {
  const y = today.getFullYear();
  const m = today.getMonth();
  const d = today.getDate();
  const start = period === "last-year" ? new Date(y, m, d - 364) : new Date(period, 0, 1);
  const end = period === "last-year" || period === y ? new Date(y, m, d) : new Date(period, 11, 31);
  const endExclusive = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
  return { start, end, endExclusive };
}

export function countActivity(dates: readonly (string | null)[]): ActivityCounts {
  const result: ActivityCounts = {};
  for (const date of dates) {
    if (!date) continue;
    const parsed = new Date(date);
    if (!Number.isFinite(parsed.getTime())) continue;
    const key = localDateString(parsed);
    result[key] = (result[key] ?? 0) + 1;
  }
  return result;
}

// Some older practice flows did not record review_history. Match the weekly
// chart's last-practiced fallback without counting the same activity twice.
export function mergeActivityCounts(reviews: ActivityCounts, words: ActivityCounts): ActivityCounts {
  const result = { ...reviews };
  for (const [key, count] of Object.entries(words)) result[key] = Math.max(result[key] ?? 0, count);
  return result;
}

export function activityLevel(count: number) {
  return count === 0 ? 0 : count <= 3 ? 1 : count <= 9 ? 2 : count <= 19 ? 3 : 4;
}

export function buildActivityCalendar(period: ActivityPeriod, today: Date, counts: ActivityCounts) {
  const { start, end } = activityPeriodRange(period, today);
  const weeks: Array<Array<{ key: string; date: Date; count: number } | null>> = [];
  const months: Array<{ label: string; column: number }> = [];
  let total = 0;
  let activeDays = 0;
  let bestDay = 0;
  const date = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12);
  let index = (date.getDay() + 6) % 7; // Monday first
  let previousMonth = -1;
  while (localDateString(date) <= localDateString(end)) {
    const column = Math.floor(index / 7);
    const row = index % 7;
    if (!weeks[column]) weeks[column] = Array(7).fill(null);
    const key = localDateString(date);
    const count = counts[key] ?? 0;
    const day = new Date(date);
    weeks[column][row] = { key, date: day, count };
    if (day.getMonth() !== previousMonth) {
      months.push({ label: day.toLocaleDateString("en", { month: "short" }), column });
      previousMonth = day.getMonth();
    }
    total += count;
    if (count > 0) activeDays++;
    bestDay = Math.max(bestDay, count);
    date.setDate(date.getDate() + 1);
    index++;
  }
  // The rolling window can start at the very end of a month. Avoid overlapping labels.
  if (months.length > 1 && months[1].column - months[0].column < 3) months.shift();
  return { weeks, months, total, activeDays, bestDay };
}
