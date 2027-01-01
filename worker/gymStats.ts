// Gym progress numbers, used by the owner's Progress page and the read-only share link.

import type { Env } from "./env";
import type {
  InsightsBodyDay,
  MuscleBalanceResponse,
  MuscleProgressResponse,
  StrengthPoint,
} from "../shared/types";
import { effectiveTimezone, getSettings, rolloverHour } from "./db";
import { addDays, todayTrackingDate } from "./time";
import { round1 } from "./util";
import { MUSCLES } from "./ai";

const RANGE_DAYS: Record<string, number> = { "30": 30, "90": 90, "180": 180, "365": 365, all: 3650 };

export const rangeDays = (range: string | undefined, fallback = 180): number =>
  RANGE_DAYS[String(range ?? "")] ?? fallback;

/** First tracking date of a window that ends today. */
export async function windowStart(env: Env, days: number): Promise<string> {
  const s = await getSettings(env);
  return addDays(todayTrackingDate(effectiveTimezone(env, s), rolloverHour(env, s)), -(days - 1));
}

/**
 * Best estimated 1RM (Epley) per exercise per day, for the strength indexes. Sets over 12
 * reps are left out (the estimate gets unreliable), as are warm-ups, bodyweight sets and machines
 * marked "weight feels off".
 * e1rm_rpe_kg adds reps in reserve from RPE; the client fills sessions without it from the
 * lift's usual effort.
 */
export async function strengthPoints(env: Env, start: string): Promise<StrengthPoint[]> {
  const rows = await env.DB.prepare(
    `SELECT st.norm_name AS norm_name, s.tracking_date AS date,
            MAX(ec.primary_muscle) AS muscle,
            MAX(st.weight_kg * (1 + st.reps / 30.0)) AS e1rm,
            -- RPE-adjusted: reps left in the tank (10 - RPE) count as extra reps.
            -- RPE under 6 is too rough to use.
            MAX(CASE WHEN st.rpe BETWEEN 6 AND 10
                     THEN st.weight_kg * (1 + (st.reps + 10 - st.rpe) / 30.0) END) AS e1rm_rpe
       FROM workout_sets st
       JOIN workout_sessions s ON s.id = st.session_id AND s.status = 'finished'
       LEFT JOIN workout_exercises we ON we.id = st.workout_exercise_id
       LEFT JOIN exercise_catalog ec ON ec.id = st.catalog_id
      WHERE s.tracking_date >= ? AND st.is_warmup = 0
        AND COALESCE(we.weight_off, 0) = 0
        AND st.weight_kg > 0 AND st.reps BETWEEN 1 AND 12
      GROUP BY st.norm_name, s.tracking_date
      ORDER BY s.tracking_date`,
  )
    .bind(start)
    .all<{
      norm_name: string;
      date: string;
      muscle: string | null;
      e1rm: number;
      e1rm_rpe: number | null;
    }>();
  return rows.results.map((r) => ({
    norm_name: r.norm_name,
    date: r.date,
    muscle: r.muscle ?? null,
    e1rm_kg: round1(Number(r.e1rm)),
    // Only when the RPE-rated sets cover the session's heaviest effort; a rated
    // back-off set alone doesn't speak for an unrated top set.
    e1rm_rpe_kg:
      r.e1rm_rpe != null && Number(r.e1rm_rpe) >= Number(r.e1rm) ? round1(Number(r.e1rm_rpe)) : null,
  }));
}

/** Strength points plus working sets per muscle per day. */
export async function muscleProgress(env: Env, start: string): Promise<MuscleProgressResponse> {
  const [points, sets] = await Promise.all([
    strengthPoints(env, start),
    env.DB.prepare(
      `SELECT s.tracking_date AS date, ec.primary_muscle AS muscle, COUNT(*) AS sets
         FROM workout_sets st
         JOIN workout_sessions s ON s.id = st.session_id AND s.status = 'finished'
         JOIN exercise_catalog ec ON ec.id = st.catalog_id
        WHERE s.tracking_date >= ? AND st.is_warmup = 0 AND ec.primary_muscle IS NOT NULL
        GROUP BY s.tracking_date, ec.primary_muscle
        ORDER BY s.tracking_date`,
    )
      .bind(start)
      .all<{ date: string; muscle: string; sets: number }>(),
  ]);
  return {
    points,
    sets: sets.results.map((r) => ({ date: r.date, muscle: r.muscle, sets: Number(r.sets) })),
  };
}

/** Lifts picked for the strength index (normalized names); null = every lift. */
export async function getKeyLifts(env: Env): Promise<string[] | null> {
  const r = await env.DB.prepare("SELECT key_lifts FROM settings WHERE id = 1").first<{
    key_lifts: string | null;
  }>();
  try {
    const v = r?.key_lifts ? JSON.parse(r.key_lifts) : null;
    if (Array.isArray(v)) return v.map(String);
  } catch {
    /* bad JSON = every lift */
  }
  return null;
}

/** Exercises + working sets per primary muscle, so neglected groups stand out. */
export async function muscleBalance(env: Env, days: number): Promise<MuscleBalanceResponse> {
  const start = await windowStart(env, days);
  const rows = await env.DB.prepare(
    `SELECT COALESCE(ec.primary_muscle, '') AS muscle,
            COUNT(*) AS exercises,
            COALESCE(SUM((SELECT COUNT(*) FROM workout_sets st
                           WHERE st.workout_exercise_id = we.id AND st.is_warmup = 0)), 0) AS sets
       FROM workout_exercises we
       JOIN workout_sessions ws ON ws.id = we.session_id AND ws.status = 'finished'
       LEFT JOIN exercise_catalog ec ON ec.id = we.catalog_id
      WHERE ws.tracking_date >= ?
      GROUP BY muscle`,
  )
    .bind(start)
    .all<{ muscle: string; exercises: number; sets: number }>();
  const by = new Map(rows.results.map((r) => [r.muscle, r]));
  const get = (m: string) => ({
    exercises: Number(by.get(m)?.exercises ?? 0),
    sets: Number(by.get(m)?.sets ?? 0),
  });
  return {
    days,
    muscles: MUSCLES.filter((m) => m !== "cardio").map((m) => ({ muscle: m, ...get(m) })),
    cardio: get("cardio"),
    // Exercises with no known muscle (free text logged before AI enrichment).
    unclassified: get(""),
  };
}

/**
 * Body weight and lean mass for the share link, scaled so the first weigh-in in range is
 * 100. The strength chart only plots % change, so the real weight never leaves the server.
 */
export async function relativeBody(
  env: Env,
  start: string,
): Promise<Array<Pick<InsightsBodyDay, "date" | "weight_kg" | "lean_mass_kg" | "body_fat_pct">>> {
  const rows = await env.DB.prepare(
    `SELECT tracking_date AS date, weight_kg, lean_mass_kg, body_fat_pct
       FROM weights WHERE source = 'wyze_scale' AND tracking_date >= ?
      ORDER BY tracking_date, measured_at`,
  )
    .bind(start)
    .all<{
      date: string;
      weight_kg: number;
      lean_mass_kg: number | null;
      body_fat_pct: number | null;
    }>();
  const byDay = new Map(rows.results.map((r) => [r.date, r])); // latest reading per day
  const days = [...byDay.values()];
  const lean = days.map(
    (r) =>
      r.lean_mass_kg ?? (r.body_fat_pct != null ? r.weight_kg * (1 - r.body_fat_pct / 100) : null),
  );
  const weight0 = days[0]?.weight_kg;
  // Its own base: sharing one with weight would reveal the lean/body-fat ratio.
  const lean0 = lean.find((v) => v != null);
  const scale = (v: number | null, base: number | null | undefined) =>
    v == null || !base ? null : Math.round((v / base) * 100_000) / 1000;
  return days.map((r, i) => ({
    date: r.date,
    weight_kg: scale(r.weight_kg, weight0),
    lean_mass_kg: scale(lean[i], lean0),
    body_fat_pct: null,
  }));
}
