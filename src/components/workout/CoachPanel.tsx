import type { WorkoutExercise } from "../../types";
import { fmtWeight, nextSetAdvice, type NextSetAction } from "../../../shared/todaysAim";
import { repsFor } from "../../../shared/liftGoals";
import { useSetCoach, useSettings } from "../../lib/queries";
import { Spinner } from "../ui";

const LABEL: Record<NextSetAction, string> = {
  up: "▲ Go up",
  hold: "＝ Stay",
  down: "▼ Go lighter",
  done: "✓ Done here",
};

/**
 * Sets that have been done. "Add set" copies the previous set, so a copy added moments ago
 * and not touched since is the set you're about to do, not one to judge.
 */
function setsDone(ex: WorkoutExercise) {
  const sets = ex.sets;
  const last = sets[sets.length - 1];
  const prev = sets[sets.length - 2];
  const upcoming =
    last != null &&
    prev != null &&
    last.updated_at === last.created_at &&
    last.rpe == null &&
    last.weight_kg === prev.weight_kg &&
    last.reps === prev.reps &&
    Date.now() - Date.parse(last.created_at) < 60_000;
  return upcoming ? sets.slice(0, -1) : sets;
}

/** "Ask coach" after a set or more: an instant rule-based read, then the AI's take on it. */
export function CoachPanel({
  sessionId,
  exercise,
  imperial,
}: {
  sessionId: string;
  exercise: WorkoutExercise;
  imperial: boolean;
}) {
  const { data, ask, isAsking, error } = useSetCoach(sessionId, exercise.id);
  const goal = useSettings().data?.settings.lift_goal ?? null;
  const done = setsDone(exercise);
  const working = done.filter((s) => !s.is_warmup && (s.reps ?? 0) > 0);
  if (!working.length) return null;

  const quick = isAsking || error
    ? nextSetAdvice(done, repsFor(exercise.target_reps, goal), exercise.target_sets, imperial)
    : null;
  const advice = quick ?? data?.advice ?? null;
  const afterSet = quick ? working.length : data?.afterSet;
  const stale = !quick && data != null && data.afterSet !== working.length;

  const next =
    advice && advice.action !== "done"
      ? [advice.weight_kg != null ? fmtWeight(advice.weight_kg, imperial) : null, advice.reps]
          .filter(Boolean)
          .join(" × ")
      : "";

  return (
    <div className="mt-2 space-y-1.5" aria-live="polite">
      {advice && (
        <div className="rounded-lg border border-[var(--pro)] bg-[var(--surface-2)] px-2.5 py-2 text-xs leading-snug">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-semibold">
              {LABEL[advice.action]}
              {next && `: ${next}`}
            </span>
            <span className="flex-none text-[10px] text-[var(--text-dim)]">
              after set {afterSet}
            </span>
          </div>
          <p className="mt-1 text-[var(--text-dim)]">{advice.message}</p>
          {isAsking && (
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-dim)]">
              <Spinner className="!h-3 !w-3" /> Quick read. The coach is looking at your sets…
            </p>
          )}
          {!isAsking && (error || (data && !data.advice.from_ai)) && (
            <p className="mt-1 text-[11px] text-[var(--warn)]">
              The AI coach didn’t answer, so this is the quick read.
            </p>
          )}
        </div>
      )}
      {!isAsking && (
        <button
          onClick={() => ask({ set_ids: done.map((s) => s.id), afterSet: working.length })}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-1.5 text-xs font-medium"
        >
          {stale ? `Ask coach about set ${working.length}` : advice ? "Ask again" : "Ask coach: what next?"}
        </button>
      )}
    </div>
  );
}
