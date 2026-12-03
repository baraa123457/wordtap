import { describe, expect, it } from "vitest";
import { calculateStreakFromWords, daysDifference, effectiveStats, previousDay } from "./dates";
import { EMPTY_STATS } from "./schemas";

describe("dates and streak calculations", () => {
  it("computes previousDay correctly without DST issues", () => {
    expect(previousDay("2026-11-16")).toBe("2026-11-15");
    expect(previousDay("2026-11-01")).toBe("2026-10-31");
    expect(previousDay("2026-01-01")).toBe("2025-12-31");
    expect(previousDay("")).toBe("");
    expect(previousDay("invalid-date")).toBe("");
  });

  it("computes daysDifference correctly", () => {
    expect(daysDifference("2026-11-22", "2026-11-22")).toBe(0);
    expect(daysDifference("2026-11-21", "2026-11-22")).toBe(1);
    expect(daysDifference("2026-11-20", "2026-11-22")).toBe(2);
    expect(daysDifference("2026-11-19", "2026-11-22")).toBe(3);
    expect(daysDifference("2026-11-18", "2026-11-22")).toBe(4);
  });

  it("calculates active hot 3-day streak when words were practiced today", () => {
    const today = "2026-11-16";
    const words = [
      { last_practiced: "2026-11-14T10:00:00Z" },
      { last_practiced: "2026-11-15T15:30:00Z" },
      { last_practiced: "2026-11-16T08:00:00Z" },
    ];
    const stats = { ...EMPTY_STATS, streak: 1, last_practice_date: today, today_xp: 300 };

    const streak = calculateStreakFromWords(words, stats, today);
    expect(streak).toBe(3);

    const eff = effectiveStats(stats, today, words);
    expect(eff.streak).toBe(3);
    expect(eff.practicedToday).toBe(true);
    expect(eff.isCold).toBe(false);
    expect(eff.coldDaysLeft).toBe(0);
    expect(eff.todayXp).toBe(300);
  });

  it("marks streak as cold with 2 days left if not practiced today yet, but practiced yesterday", () => {
    const today = "2026-11-16";
    const words = [
      { last_practiced: "2026-11-14T10:00:00Z" },
      { last_practiced: "2026-11-15T15:30:00Z" },
    ];
    const stats = { ...EMPTY_STATS, streak: 2, last_practice_date: "2026-11-15", today_xp: 0 };

    const streak = calculateStreakFromWords(words, stats, today);
    expect(streak).toBe(2);

    const eff = effectiveStats(stats, today, words);
    expect(eff.streak).toBe(2);
    expect(eff.practicedToday).toBe(false);
    expect(eff.isCold).toBe(true);
    expect(eff.coldDaysLeft).toBe(2);
  });

  it("preserves streak as cold (1 day left) when 1 day was missed (last practice 2 days ago)", () => {
    const today = "2026-11-16";
    const words = [
      { last_practiced: "2026-11-13T10:00:00Z" },
      { last_practiced: "2026-11-14T15:30:00Z" },
    ];
    const stats = { ...EMPTY_STATS, streak: 2, last_practice_date: "2026-11-14", today_xp: 0 };

    const streak = calculateStreakFromWords(words, stats, today);
    expect(streak).toBe(2);

    const eff = effectiveStats(stats, today, words);
    expect(eff.streak).toBe(2);
    expect(eff.practicedToday).toBe(false);
    expect(eff.isCold).toBe(true);
    expect(eff.coldDaysLeft).toBe(1);
  });

  it("expires the streak when 3 days have passed since the last practice (no fake countdown)", () => {
    const today = "2026-11-16";
    const words = [
      { last_practiced: "2026-11-12T10:00:00Z" },
      { last_practiced: "2026-11-13T15:30:00Z" },
    ];
    const stats = { ...EMPTY_STATS, streak: 2, last_practice_date: "2026-11-13", today_xp: 0 };

    expect(calculateStreakFromWords(words, stats, today)).toBe(0);

    const eff = effectiveStats(stats, today, words);
    expect(eff.streak).toBe(0);
    expect(eff.practicedToday).toBe(false);
    expect(eff.isCold).toBe(false);
    expect(eff.coldDaysLeft).toBe(0);
  });

  it("never shows a cold countdown below 1 day: it either has days left or is expired", () => {
    const today = "2026-11-16";
    const base = { ...EMPTY_STATS, streak: 5, today_xp: 0 };
    const cases: Array<[string, boolean, number]> = [
      ["2026-11-15", true, 2], // yesterday
      ["2026-11-14", true, 1], // 2 days ago: today is the last chance
      ["2026-11-13", false, 0], // 3 days ago: expired
      ["2026-11-01", false, 0], // long gone: still expired, not "1d left" forever
    ];
    for (const [last, cold, left] of cases) {
      const eff = effectiveStats({ ...base, last_practice_date: last }, today, [
        { last_practiced: `${last}T10:00:00Z` },
      ]);
      expect(eff.isCold).toBe(cold);
      expect(eff.coldDaysLeft).toBe(left);
      expect(eff.streak).toBe(cold ? 5 : 0);
    }
  });

  it("continues the streak when practicing again inside the cold window", () => {
    const today = "2026-11-16";
    // 5-day streak, missed one day (last practice 2 days ago), practiced today
    const words = [
      { last_practiced: "2026-11-14T10:00:00Z" },
      { last_practiced: "2026-11-16T14:00:00Z" },
    ];
    const stats = { ...EMPTY_STATS, streak: 5, last_practice_date: "2026-11-14", today_xp: 0 };

    expect(calculateStreakFromWords(words, stats, today)).toBe(6);

    const eff = effectiveStats(stats, today, words);
    expect(eff.streak).toBe(6);
    expect(eff.practicedToday).toBe(true);
    expect(eff.isCold).toBe(false);
    expect(eff.coldDaysLeft).toBe(0);
  });

  it("restarts at 1 when practicing again after the streak expired", () => {
    const today = "2026-11-16";
    // 5-day streak, stopped for 4 days, practiced today
    const words = [
      { last_practiced: "2026-11-12T10:00:00Z" },
      { last_practiced: "2026-11-16T14:00:00Z" },
    ];
    const stats = { ...EMPTY_STATS, streak: 5, last_practice_date: "2026-11-12", today_xp: 0 };

    expect(calculateStreakFromWords(words, stats, today)).toBe(1);

    const eff = effectiveStats(stats, today, words);
    expect(eff.streak).toBe(1);
    expect(eff.practicedToday).toBe(true);
    expect(eff.isCold).toBe(false);
  });

  it("does not let best_streak inflate the current streak", () => {
    const today = "2026-11-16";
    const words = [{ last_practiced: "2026-11-15T10:00:00Z" }];
    // Current run is 2 days, but the all-time best is 30
    const stats = { ...EMPTY_STATS, streak: 2, best_streak: 30, last_practice_date: "2026-11-15", today_xp: 0 };

    expect(calculateStreakFromWords(words, stats, today)).toBe(2);
    expect(effectiveStats(stats, today, words).streak).toBe(2);

    // Practicing today continues 2 -> 3 (not 30 -> 31)
    const practicedToday = [...words, { last_practiced: "2026-11-16T09:00:00Z" }];
    expect(calculateStreakFromWords(practicedToday, stats, today)).toBe(3);
    expect(effectiveStats(stats, today, practicedToday).streak).toBe(3);

    // An expired streak shows 0 even though the record is 30
    const old = { ...stats, last_practice_date: "2026-11-01" };
    expect(effectiveStats(old, today, [{ last_practiced: "2026-11-01T10:00:00Z" }]).streak).toBe(0);
  });
});
