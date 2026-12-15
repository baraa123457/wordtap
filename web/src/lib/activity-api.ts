import { activityPeriodRange, countActivity, type ActivityCounts, type ActivityPeriod } from "./activity-calendar";
import { getSupabase } from "./supabase";

export async function fetchActivityCalendar(period: ActivityPeriod, today: Date, signal: AbortSignal) {
  const supabase = getSupabase();
  const { start, endExclusive } = activityPeriodRange(period, today);
  const counts: ActivityCounts = {};
  const size = 1000;
  // Review history has owner-only RLS. Fetch only timestamps, lazily and in
  // stable pages so heavy learners are not silently capped at 500 reviews.
  for (let offset = 0; ; offset += size) {
    const { data, error } = await supabase.from("review_history")
      .select("review_date")
      .gte("review_date", start.toISOString())
      .lt("review_date", endExclusive.toISOString())
      .order("review_date", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + size - 1)
      .abortSignal(signal);
    if (error) throw new Error("Could not load learning activity.");
    if (!data) throw new Error("Could not load learning activity.");
    const page = countActivity(data.map((row) => row.review_date));
    for (const [key, count] of Object.entries(page)) counts[key] = (counts[key] ?? 0) + count;
    if (data.length < size) break;
  }
  return counts;
}

export async function fetchFirstActivityYear(signal: AbortSignal): Promise<number | null> {
  const { data, error } = await getSupabase().from("review_history")
    .select("review_date")
    .order("review_date", { ascending: true })
    .limit(1)
    .abortSignal(signal);
  if (error) throw new Error("Could not load available years.");
  return data?.length ? new Date(data[0].review_date).getFullYear() : null;
}
