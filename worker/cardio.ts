// Cardio summary from Whoop workouts (whoop_data rows, CSV- or API-sourced).
import type { Env } from "./env";
import type { CardioSession, CardioSummary, CardioWeek } from "../shared/types";
import { effectiveTimezone, getSettings, rolloverHour } from "./db";
import { addDays, todayTrackingDate } from "./time";

const LIFTING = /weight\s*lifting|power\s*lifting|functional fitness|strength|crossfit|bodybuilding/i;
// Counted as activity, not cardio: chores, mobility, and Whoop's unnamed "Activity".
const OTHER = /^activity$|yard work|gardening|cleaning|shovel|yoga|pilates|stretch|meditat|massage|sauna|ice bath/i;
export const HARD_STRAIN = 12;
export const HARD_ZONE_MINUTES = 10;

export const activityKind = (name: string): CardioSession["kind"] =>
  LIFTING.test(name) ? "lifting" : OTHER.test(name.trim()) ? "other" : "cardio";

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Monday of the week containing an ISO date. */
export function weekStart(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((dow + 6) % 7));
}

/** One whoop_data workout row → a session. Zone time from the API's milliseconds, else the CSV's %. */
export function toSession(r: { tracking_date: string; occurred_at: string; data: string }): CardioSession | null {
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(r.data) as Record<string, unknown>;
  } catch {
    return null;
  }
  const minutes = num(d["Duration (min)"]) ?? 0;
  const activity = String(d["Activity name"] ?? "Activity") || "Activity";
  const z = (d._whoop as { zone_durations_milli?: Record<string, number> } | undefined)
    ?.zone_durations_milli;
  const hardMs = z ? (z.zone_four_milli ?? 0) + (z.zone_five_milli ?? 0) : null;
  const hardPct = (num(d["HR Zone 4 %"]) ?? 0) + (num(d["HR Zone 5 %"]) ?? 0);
  const hard_minutes = Math.round(
    hardMs != null && Object.keys(z!).length ? hardMs / 60_000 : (hardPct / 100) * minutes,
  );
  const strain = num(d["Activity Strain"]);
  const kind = activityKind(activity);
  const start = Date.parse(r.occurred_at);
  return {
    date: r.tracking_date,
    started_at: r.occurred_at,
    ended_at: new Date(start + minutes * 60_000).toISOString(),
    activity,
    kind,
    minutes: Math.round(minutes),
    strain,
    hard_minutes,
    kcal: num(d["Energy burned (cal)"]),
    hard: kind === "cardio" && ((strain ?? 0) >= HARD_STRAIN || hard_minutes >= HARD_ZONE_MINUTES),
  };
}

const avg = (xs: number[]) =>
  xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;

export function summarize(sessions: CardioSession[], today: string, weeks: number, nowMs: number): CardioSummary {
  const thisWeek = weekStart(today);
  const starts = Array.from({ length: weeks }, (_, i) => addDays(thisWeek, -7 * (weeks - 1 - i)));
  const out: CardioWeek[] = starts.map((ws) => {
    const inWeek = sessions.filter((s) => weekStart(s.date) === ws);
    const cardio = inWeek.filter((s) => s.kind === "cardio");
    const lifting = inWeek.filter((s) => s.kind === "lifting");
    return {
      week_start: ws,
      cardio_minutes: cardio.reduce((a, s) => a + s.minutes, 0),
      cardio_sessions: cardio.length,
      hard_minutes: cardio.reduce((a, s) => a + s.hard_minutes, 0),
      avg_strain: avg(cardio.map((s) => s.strain).filter((x): x is number => x != null)),
      other_minutes: inWeek.filter((s) => s.kind === "other").reduce((a, s) => a + s.minutes, 0),
      lifting_sessions: lifting.length,
      lifting_avg_strain: avg(lifting.map((s) => s.strain).filter((x): x is number => x != null)),
    };
  });
  const newestFirst = [...sessions].sort((a, b) => b.started_at.localeCompare(a.started_at));
  const cardio = newestFirst.filter((s) => s.kind === "cardio");
  const last_hard =
    cardio.find((s) => s.hard && nowMs - Date.parse(s.ended_at) <= 48 * 3_600_000) ?? null;
  return { today, weeks: out, recent: cardio.slice(0, 6), last_hard, has_data: sessions.length > 0 };
}

/** ?weeks= for the cardio endpoints: 9 unless asked, at most about a year. */
export const cardioWeeks = (q: string | undefined): number =>
  Math.min(53, Math.max(1, Math.round(Number(q)) || 9));

export async function cardioSummary(env: Env, weeks = 9): Promise<CardioSummary> {
  const s = await getSettings(env);
  const today = todayTrackingDate(effectiveTimezone(env, s), rolloverHour(env, s));
  const from = addDays(weekStart(today), -7 * (weeks - 1));
  const rows = await env.DB.prepare(
    `SELECT tracking_date, occurred_at, data FROM whoop_data
      WHERE file = 'workouts' AND tracking_date >= ? AND occurred_at IS NOT NULL
      ORDER BY source, occurred_at`,
  )
    .bind(from)
    .all<{ tracking_date: string; occurred_at: string; data: string }>();
  // The same workout can be stored twice (API sync and CSV import, or two exports) with start
  // times a little apart. Count it once; API rows sort first, so they win.
  const sessions: CardioSession[] = [];
  for (const x of rows.results.map(toSession)) {
    if (!x) continue;
    const t = Date.parse(x.started_at);
    if (!sessions.some((y) => Math.abs(Date.parse(y.started_at) - t) < 3 * 60_000)) sessions.push(x);
  }
  return summarize(sessions, today, weeks, Date.now());
}
