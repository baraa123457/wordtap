import { describe, expect, it } from "vitest";
import { activityLevel, activityPeriodRange, buildActivityCalendar, countActivity, mergeActivityCounts } from "./activity-calendar";
import { localDateString } from "./dates";

describe("activity calendar", () => {
  const today = new Date(2026, 11, 16, 12);

  it("includes exactly 365 local dates and ends today", () => {
    const { start, endExclusive } = activityPeriodRange("last-year", today);
    const chart = buildActivityCalendar("last-year", today, { "2026-12-16": 6, "2026-12-17": 99 });
    const days = chart.weeks.flat().filter((day) => day !== null);
    expect(days).toHaveLength(365);
    expect(days[0].key).toBe(localDateString(start));
    expect(days.at(-1)?.key).toBe("2026-12-16");
    expect(localDateString(endExclusive)).toBe("2026-12-17");
    expect(chart.total).toBe(6);
  });

  it("shows leap years, aligns Mondays, and reports meaningful totals", () => {
    const chart = buildActivityCalendar(2024, today, { "2024-01-01": 2, "2024-02-29": 7, "2024-12-31": 3 });
    expect(chart.weeks[0][0]?.key).toBe("2024-01-01");
    expect(chart.weeks.flat().filter(Boolean)).toHaveLength(366);
    expect(chart.total).toBe(12);
    expect(chart.activeDays).toBe(3);
    expect(chart.bestDay).toBe(7);
  });

  it("pads the first week and never counts future dates", () => {
    const chart = buildActivityCalendar(2026, new Date(2026, 0, 3, 12), { "2026-01-04": 10 });
    expect(chart.weeks[0].map((day) => day?.key ?? null)).toEqual([null, null, null, "2026-01-01", "2026-01-02", "2026-01-03", null]);
    expect(chart.total).toBe(0);
  });

  it("aggregates local dates without double-counting legacy practice", () => {
    const date = new Date(2026, 11, 16, 10).toISOString();
    const counts = countActivity([date, date, "invalid", null]);
    expect(counts).toEqual({ "2026-12-16": 2 });
    expect(mergeActivityCounts(counts, { "2026-12-16": 1, "2026-12-15": 3 })).toEqual({ "2026-12-16": 2, "2026-12-15": 3 });
  });

  it("uses consistent intensity levels across periods", () => {
    expect([0, 1, 3, 4, 9, 10, 19, 20, 100].map(activityLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});
