import type { Stats } from "./schemas";

/** YYYY-MM-DD in the learner's own time zone. */
export function localDateString(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function previousDay(date: string): string {
  if (!date || typeof date !== "string" || !date.includes("-")) return "";
  const parts = date.split("-").map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (!y || !m || !d || isNaN(y) || isNaN(m) || isNaN(d)) return "";
  // Using noon (12:00) prevents daylight saving shifts from rolling back an extra day
  const prev = new Date(y, m - 1, d - 1, 12, 0, 0);
  return localDateString(prev);
}

/** Computes the difference in calendar days between two YYYY-MM-DD dates (toDay - fromDay). */
export function daysDifference(fromDay: string, toDay: string): number {
  if (!fromDay || !toDay || typeof fromDay !== "string" || typeof toDay !== "string") return 999;
  const parts1 = fromDay.split("-").map(Number);
  const parts2 = toDay.split("-").map(Number);
  if (parts1.length < 3 || parts2.length < 3) return 999;
  const [y1, m1, d1] = parts1;
  const [y2, m2, d2] = parts2;
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2 || isNaN(y1) || isNaN(m1) || isNaN(d1) || isNaN(y2) || isNaN(m2) || isNaN(d2)) return 999;
  const dt1 = new Date(y1, m1 - 1, d1, 12, 0, 0);
  const dt2 = new Date(y2, m2 - 1, d2, 12, 0, 0);
  const diffMs = dt2.getTime() - dt1.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export type EffectiveStats = {
  streak: number;
  todayXp: number;
  practicedToday: boolean;
  isCold: boolean;
  coldDaysLeft: number;
};

/**
 * A streak survives until this many calendar days have passed since the last practice day:
 *   practiced yesterday (1 day ago) -> cold, 2 days left
 *   practiced 2 days ago            -> cold, 1 day left
 *   practiced 3+ days ago           -> the streak has expired
 * Keep in sync with record_practice() in supabase/migrations/021_honest_cold_streak.sql.
 */
export const STREAK_EXPIRY_DAYS = 3;

/** Days left to save a cold streak (0 = expired). */
export function coldDaysLeftFor(daysSinceLastPractice: number): number {
  return Math.max(0, STREAK_EXPIRY_DAYS - daysSinceLastPractice);
}

type PracticedWord = { last_practiced?: string | null };

/** Every calendar day (YYYY-MM-DD) on which the learner practised, from stats and word history. */
function practiceDateSet(words: PracticedWord[], stats: Stats): Set<string> {
  const dates = new Set<string>();
  if (stats.last_practice_date) dates.add(stats.last_practice_date);
  for (const w of words) {
    if (w.last_practiced) dates.add(localDateString(new Date(w.last_practiced)));
  }
  return dates;
}

/** Latest practice day strictly before `today`, or "" when there is none. */
function latestPracticeDayBefore(dates: Set<string>, today: string): string {
  let latest = "";
  for (const d of dates) {
    if (d < today && d > latest) latest = d;
  }
  return latest;
}

/** The stored current streak. Never use best_streak here: it is a record, not the current run. */
function storedStreak(stats: Stats): number {
  return Math.max(stats.streak || 0, 0);
}

/**
 * Calculates the current daily practice streak from word review history and stats.
 * - Practiced today: continues the streak if it was still alive (practiced within the
 *   last STREAK_EXPIRY_DAYS - 1 days), otherwise a new streak starts at 1.
 * - Not practiced yet today: the streak is shown while it is alive, and is 0 once expired.
 */
export function calculateStreakFromWords(
  words: PracticedWord[],
  stats: Stats,
  today: string = localDateString(),
): number {
  const dates = practiceDateSet(words, stats);
  const current = storedStreak(stats);

  if (dates.size === 0) {
    return current;
  }

  // Was the streak still alive going into today? (a legacy streak without any date counts as alive)
  const prev = latestPracticeDayBefore(dates, today);
  const alive = prev ? coldDaysLeftFor(daysDifference(prev, today)) > 0 : current > 0;

  if (dates.has(today)) {
    // Consecutive days ending today, according to the practice history
    let consecutive = 1;
    let checkDate = previousDay(today);
    while (dates.has(checkDate)) {
      consecutive++;
      checkDate = previousDay(checkDate);
    }

    // If today was already recorded in user_stats the stored streak already includes it.
    const wasAlreadyRecordedToday = stats.last_practice_date === today;
    const continued = wasAlreadyRecordedToday ? current : alive ? current + 1 : 1;

    return Math.max(continued, consecutive, 1);
  }

  return alive ? current : 0;
}

/** Streak and today's XP as the learner should see them right now. */
export function effectiveStats(
  stats: Stats,
  today: string = localDateString(),
  words?: PracticedWord[],
): EffectiveStats {
  const current = storedStreak(stats);
  const dates = practiceDateSet(words ?? [], stats);
  const practicedToday = dates.has(today);

  if (practicedToday) {
    const computedStreak = words ? calculateStreakFromWords(words, stats, today) : Math.max(current, 1);
    return {
      streak: Math.max(computedStreak, 1),
      todayXp: stats.today_xp,
      practicedToday: true,
      isCold: false,
      coldDaysLeft: 0,
    };
  }

  // Not practiced today yet: the streak is cold while it can still be saved.
  if (current > 0) {
    const prev = latestPracticeDayBefore(dates, today);
    const daysSince = prev ? daysDifference(prev, today) : 1; // legacy streak without a date
    const left = coldDaysLeftFor(daysSince);
    if (left > 0) {
      return {
        streak: current,
        todayXp: 0,
        practicedToday: false,
        isCold: true,
        coldDaysLeft: left,
      };
    }
  }

  // No streak, or it expired: nothing to save any more.
  return { streak: 0, todayXp: 0, practicedToday: false, isCold: false, coldDaysLeft: 0 };
}
