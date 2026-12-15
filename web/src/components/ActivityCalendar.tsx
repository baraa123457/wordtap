"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fetchActivityCalendar, fetchFirstActivityYear } from "@/lib/activity-api";
import { activityLevel, buildActivityCalendar, countActivity, mergeActivityCounts, type ActivityCounts, type ActivityPeriod } from "@/lib/activity-calendar";
import { localDateString } from "@/lib/dates";
import type { Word } from "@/lib/schemas";

const COLORS = ["bg-line", "bg-emerald-200 dark:bg-emerald-950", "bg-emerald-400/75 dark:bg-emerald-700", "bg-emerald-500 dark:bg-emerald-500", "bg-emerald-700 dark:bg-emerald-300"];
const LEVEL_LABELS = ["0", "1–3", "4–9", "10–19", "20+"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dayLabel = (date: Date, count: number) => `${date.toLocaleDateString("en", { weekday: "short", month: "long", day: "numeric", year: "numeric" })} · ${count} ${count === 1 ? "activity" : "activities"}`;

export function ActivityCalendar({ today, words }: { today: Date; words: Word[] }) {
  const [period, setPeriod] = useState<ActivityPeriod>("last-year");
  const [firstYear, setFirstYear] = useState<number | null>(null);
  const [state, setState] = useState<{ period: ActivityPeriod; counts: ActivityCounts } | { period: ActivityPeriod; error: true } | null>(null);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const currentYear = today.getFullYear();
  const todayKey = localDateString(today);
  const wordCounts = useMemo(() => countActivity(words.map((word) => word.last_practiced)), [words]);
  const earliestWordYear = Math.min(currentYear, ...Object.keys(wordCounts).map((key) => Number(key.slice(0, 4))));
  const earliest = Math.min(currentYear - 1, earliestWordYear, firstYear ?? currentYear);
  const years = Array.from({ length: currentYear - earliest + 1 }, (_, i) => currentYear - i);

  useEffect(() => {
    const controller = new AbortController();
    fetchFirstActivityYear(controller.signal).then((year) => {
      if (!controller.signal.aborted) setFirstYear(year);
    }).catch(() => { /* The current and previous years are still available. */ });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchActivityCalendar(period, today, controller.signal).then((counts) => {
      if (!controller.signal.aborted) setState({ period, counts });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ period, error: true });
    });
    return () => controller.abort();
  }, [period, today, retry]);

  const result = state?.period === period ? state : null;
  const chart = useMemo(() => result && "counts" in result
    ? buildActivityCalendar(period, today, mergeActivityCounts(result.counts, wordCounts)) : null,
  [period, today, result, wordCounts]);
  const days = chart?.weeks.flat().filter((day) => day !== null) ?? [];
  const activeKey = selected && days.some((day) => day.key === selected) ? selected : days.at(-1)?.key;
  const activeDay = days.find((day) => day.key === (hovered ?? activeKey));

  useEffect(() => {
    if (chart && scrollRef.current) scrollRef.current.scrollLeft = period === "last-year" || period === currentYear ? scrollRef.current.scrollWidth : 0;
  }, [chart, period, currentYear]);

  return (
    <section id="learning-activity-calendar" aria-label="Learning activity calendar" className="apple-card min-w-0 p-4 sm:p-5 grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-ink">Learning activity</h2>
          <p className="mt-0.5 text-xs text-muted">Your review and exercise history, day by day.</p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-muted">
          Period
          <select aria-label="Activity period" value={period} className="rounded-lg border border-line bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink" onChange={(event) => {
            setSelected(null); setHovered(null); setState(null);
            setPeriod(event.target.value === "last-year" ? "last-year" : Number(event.target.value));
          }}>
            <option value="last-year">Last 365 days</option>
            {years.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
      </div>
      {!result ? <p role="status" className="py-10 text-center text-sm text-muted">Loading learning activity…</p> : "error" in result ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-bad-soft p-3 text-xs text-bad-ink">
          Could not load activity history.
          <button type="button" className="btn text-xs" onClick={() => { setState(null); setRetry((n) => n + 1); }}>Retry</button>
        </div>
      ) : chart && (
        <>
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-line bg-surface-elevated p-3 sm:p-4">
            {[["Activities", chart.total], ["Active days", chart.activeDays], ["Most in a day", chart.bestDay]].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <p className="text-xs text-muted">{label}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-ink">{Number(value).toLocaleString()}</p>
              </div>
            ))}
          </div>
          <div ref={scrollRef} className="max-w-full overflow-x-auto pb-2">
            <div className="grid w-max gap-1" style={{ gridTemplateColumns: `34px repeat(${chart.weeks.length}, 13px)`, gridTemplateRows: "20px repeat(7, 13px)" }}>
              {chart.months.map((month, i) => <span key={i} style={{ gridColumn: month.column + 2, gridRow: 1 }} className="whitespace-nowrap text-[10px] font-medium text-muted">{month.label}</span>)}
              {DAYS.map((day, i) => <span key={day} style={{ gridColumn: 1, gridRow: i + 2 }} className="self-center text-[10px] text-muted">{i % 2 === 0 ? day : ""}</span>)}
              {chart.weeks.flatMap((week, column) => week.map((day, row) => day && (
                <button key={day.key} ref={(el) => { cellRefs.current[day.key] = el; }} type="button"
                  aria-label={dayLabel(day.date, day.count)} title={dayLabel(day.date, day.count)}
                  tabIndex={activeKey === day.key ? 0 : -1}
                  onClick={() => setSelected(day.key)} onFocus={() => setSelected(day.key)}
                  onMouseEnter={() => setHovered(day.key)} onMouseLeave={() => setHovered(null)}
                  onKeyDown={(event) => {
                    const delta = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[event.key];
                    if (delta === undefined) return;
                    event.preventDefault();
                    const next = new Date(day.date); next.setDate(next.getDate() + delta);
                    cellRefs.current[localDateString(next)]?.focus();
                  }}
                  style={{ gridColumn: column + 2, gridRow: row + 2 }}
                  className={`aspect-square w-full rounded-[3px] ${COLORS[activityLevel(day.count)]} cursor-pointer transition-colors hover:outline hover:outline-1 hover:outline-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-subtitle ${day.key === todayKey ? "ring-1 ring-inset ring-subtitle" : ""}`}
                />
              )))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
            <p aria-live="polite" className="tabular-nums text-ink">{activeDay ? dayLabel(activeDay.date, activeDay.count) : "Select a day to see your activity."}</p>
            <div className="flex items-center gap-1.5" aria-label="Activity intensity">
              Less {COLORS.map((color, i) => <span key={color} title={`${LEVEL_LABELS[i]} activities`} className={`h-3.5 w-3.5 rounded-[3px] ${color}`} />)} More
            </div>
          </div>
        </>
      )}
    </section>
  );
}
