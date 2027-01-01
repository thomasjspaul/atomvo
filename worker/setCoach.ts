// "Ask coach" between sets: gathers what the AI needs, checks its answer, and falls back
// to the rule-based read when it can't be used.

import type { Env } from "./env";
import type { ExercisePerformedSet, SetCoachResponse } from "../shared/types";
import { fmtWeight, nextSetAdvice, todaysAim } from "../shared/todaysAim";
import { LIFT_GOAL_INFO, repsFor } from "../shared/liftGoals";
import { getSettings, rowToWorkoutSet } from "./db";
import { setCoach } from "./ai";
import { kgToLb, lbToKg } from "./nutrition";

/** The AI may move the weight at most this far from the last set. */
const MAX_CHANGE = 0.2;

function describeSets(sets: ExercisePerformedSet[], imperial: boolean): string {
  return sets
    .map((s) => {
      const w = s.weight_kg == null ? "bodyweight" : fmtWeight(s.weight_kg, imperial);
      const rpe = s.rpe == null ? "" : s.rpe <= 5 ? " @ RPE under 6" : ` @ RPE ${s.rpe}`;
      return `${s.is_warmup ? "warm-up " : ""}${w} x ${s.reps ?? "?"}${rpe}`;
    })
    .join("; ");
}

/** This exercise's last few finished sessions, newest first, with the same "feels off" mark. */
async function previousSessions(
  env: Env,
  o: { normName: string; catalogId: string | null; sessionId: string; onOrBefore: string; weightOff: boolean; machine: string | null },
): Promise<{ date: string; sets: ExercisePerformedSet[] }[]> {
  const rows = await env.DB.prepare(
    `SELECT st.*, s.tracking_date AS session_date
       FROM workout_sets st
       JOIN workout_sessions s ON s.id = st.session_id AND s.status = 'finished'
       JOIN workout_exercises we ON we.id = st.workout_exercise_id AND we.weight_off = ?5
        AND COALESCE(we.machine, '') = ?6 COLLATE NOCASE
      WHERE (st.norm_name = ?1 OR (?2 IS NOT NULL AND st.catalog_id = ?2))
        AND s.id != ?3 AND s.tracking_date <= ?4
      ORDER BY s.tracking_date DESC, s.started_at DESC, st.set_number
      LIMIT 40`,
  )
    .bind(o.normName, o.catalogId, o.sessionId, o.onOrBefore, o.weightOff ? 1 : 0, o.machine ?? "")
    .all<Record<string, unknown>>();
  const by = new Map<string, { date: string; sets: ExercisePerformedSet[] }>();
  for (const r of rows.results) {
    const id = String(r.session_id);
    const cur = by.get(id) ?? { date: String(r.session_date), sets: [] };
    cur.sets.push(rowToWorkoutSet(r));
    by.set(id, cur);
  }
  return [...by.values()].slice(0, 4);
}

/** null when there's no set with reps to go on (or no such exercise). */
export async function coachSets(
  env: Env,
  o: { sessionId: string; exId: string; setIds: string[] | null },
): Promise<SetCoachResponse | null> {
  const [ex, setRows, others, settings] = await Promise.all([
    env.DB.prepare(
      `SELECT we.name, we.norm_name, we.catalog_id, we.target_sets, we.target_reps, we.position, we.weight_off, we.machine,
              ws.units, ws.tracking_date, ec.primary_muscle
         FROM workout_exercises we
         JOIN workout_sessions ws ON ws.id = we.session_id
         LEFT JOIN exercise_catalog ec ON ec.id = we.catalog_id
        WHERE we.id = ? AND we.session_id = ?`,
    )
      .bind(o.exId, o.sessionId)
      .first<{
        name: string;
        norm_name: string;
        catalog_id: string | null;
        target_sets: number | null;
        target_reps: string | null;
        position: number;
        weight_off: number;
        machine: string | null;
        units: string | null;
        tracking_date: string;
        primary_muscle: string | null;
      }>(),
    env.DB.prepare("SELECT * FROM workout_sets WHERE workout_exercise_id = ? ORDER BY set_number")
      .bind(o.exId)
      .all<Record<string, unknown>>(),
    env.DB.prepare(
      `SELECT we.name, ec.primary_muscle AS muscle, COUNT(*) AS sets
         FROM workout_exercises we
         JOIN workout_sets st ON st.workout_exercise_id = we.id AND st.is_warmup = 0
         LEFT JOIN exercise_catalog ec ON ec.id = we.catalog_id
        WHERE we.session_id = ? AND we.id != ?
        GROUP BY we.id ORDER BY MIN(st.created_at)`,
    )
      .bind(o.sessionId, o.exId)
      .all<{ name: string; muscle: string | null; sets: number }>(),
    getSettings(env),
  ]);
  if (!ex) return null;

  const keep = o.setIds && new Set(o.setIds);
  const today = setRows.results.map(rowToWorkoutSet).filter((s) => !keep || keep.has(s.id));
  const imperial = (ex.units ?? settings.units) === "imperial";
  const weightOff = ex.weight_off === 1;
  const targetReps = repsFor(ex.target_reps, settings.lift_goal);
  const rule = nextSetAdvice(today, targetReps, ex.target_sets, imperial);
  if (!rule) return null;
  const fallback: SetCoachResponse = { ...rule, from_ai: false };
  if (!env.COHERE_API_KEY) return fallback;

  const prev = await previousSessions(env, {
    normName: ex.norm_name,
    catalogId: ex.catalog_id,
    sessionId: o.sessionId,
    onOrBefore: ex.tracking_date,
    weightOff,
    machine: ex.machine,
  });
  const aim = todaysAim(prev[0] ?? null, targetReps, imperial);
  const working = today.filter((s) => !s.is_warmup && (s.reps ?? 0) > 0);
  const brief = [
    `Exercise: ${ex.name}${ex.primary_muscle ? ` (${ex.primary_muscle})` : ""}`,
    `Plan: ${ex.target_sets ?? "about 3"} working sets${targetReps ? ` of ${targetReps} reps` : ""}. Working sets done so far: ${working.length}.`,
    ...(weightOff
      ? [
          `The lifter marked this machine${ex.machine ? ` ("${ex.machine}")` : ""} as feeling off: the weight on the stack feels heavier or lighter than it should. Its numbers only compare with the previous sessions below, if any, which were on ${ex.machine ? "this same machine" : "machines marked the same way"}. Go by reps and RPE, and don't compare it with their usual weight.`,
        ]
      : []),
    `Today's aim: ${aim.headline}`,
    `Today's sets, in order: ${describeSets(today, imperial)}`,
    prev.length
      ? `Previous sessions, newest first:\n${prev.map((p) => `- ${p.date}: ${describeSets(p.sets, imperial)}`).join("\n")}`
      : weightOff
        ? "No previous sessions on this machine."
        : "No previous sessions of this exercise.",
    others.results.length
      ? `Already done today: ${others.results.map((x) => `${x.name}${x.muscle ? ` (${x.muscle})` : ""} ${x.sets} sets`).join(", ")}`
      : "This is the first exercise today.",
  ].join("\n");

  const ai = await setCoach(env, {
    model: settings.cohere_model,
    unit: imperial ? "lb" : "kg",
    goal: settings.lift_goal
      ? LIFT_GOAL_INFO[settings.lift_goal].coach
      : settings.goal.replace("_", " "),
    notes: settings.lift_notes,
    brief,
  });
  if (!ai) return fallback;
  if (ai.action === "done") {
    return { action: "done", weight_kg: null, reps: null, message: ai.message, from_ai: true };
  }

  const lastKg = working[working.length - 1].weight_kg;
  if (lastKg == null) {
    return { action: ai.action, weight_kg: null, reps: ai.reps ?? rule.reps, message: ai.message, from_ai: true };
  }
  // The message quotes the AI's own weight, so an implausible one can't just be clamped.
  const kg = ai.weight == null ? null : imperial ? lbToKg(ai.weight) : ai.weight;
  const oneStep = imperial ? 5 / kgToLb(1) : 2.5;
  const limit = Math.max(lastKg * MAX_CHANGE, oneStep) + 0.05;
  if (kg == null || Math.abs(kg - lastKg) > limit) return fallback;
  const action = kg > lastKg + 0.3 ? "up" : kg < lastKg - 0.3 ? "down" : "hold";
  return { action, weight_kg: kg, reps: ai.reps ?? rule.reps, message: ai.message, from_ai: true };
}
