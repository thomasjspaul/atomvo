import { useMemo, useState } from "react";
import type { WorkoutExercise } from "../../types";
import { aimMet, todaysAim, type AimKind } from "../../../shared/todaysAim";
import { LIFT_GOAL_INFO, repsFor } from "../../../shared/liftGoals";
import { useSettings } from "../../lib/queries";
import { movementPurpose } from "../../../shared/muscles";

const ICON: Record<AimKind, string> = {
  first: "◎",
  add_weight: "▲",
  beat_reps: "＋",
  drop: "▼",
  bodyweight: "＋",
};

/** Today's target for this exercise, from double progression on last time's sets. */
export function TodaysAimPanel({
  exercise,
  imperial,
}: {
  exercise: WorkoutExercise;
  imperial: boolean;
}) {
  const [open, setOpen] = useState(false);
  const goal = useSettings().data?.settings.lift_goal ?? null;
  const reps = repsFor(exercise.target_reps, goal);
  const aim = useMemo(() => todaysAim(exercise.last, reps, imperial), [exercise.last, reps, imperial]);
  const met = aimMet(aim, exercise.sets);
  const purpose = (exercise.slot?.movements ?? []).map(movementPurpose).filter(Boolean).join(" ");

  return (
    <button
      type="button"
      onClick={() => setOpen((o) => !o)}
      className={`w-full rounded-lg border px-2.5 py-1.5 text-left text-[11px] ${
        met
          ? "border-[var(--pro)] bg-[var(--surface-2)]"
          : "border-[var(--border)] bg-[var(--surface)]"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0">
          <span className="mr-1 text-[10px] font-semibold uppercase text-[var(--text-dim)]">
            Today's aim
          </span>
          <span className="font-medium text-[var(--text)]">
            {ICON[aim.kind]} {aim.headline}
          </span>
        </span>
        <span className="flex-none text-[var(--text-dim)]">
          {met ? <span className="font-semibold text-[var(--pro)]">✓ beaten</span> : open ? "▾" : "▸"}
        </span>
      </div>
      {open && (
        <div className="mt-1 space-y-1 leading-snug text-[var(--text-dim)]">
          <p>{aim.detail}</p>
          <p>
            {goal === "general"
              ? "Sets: RPE 7–8 (2–3 reps left)."
              : "Sets: first at RPE 7, the rest at RPE 8–9 (1–2 reps left)."}
            {goal && ` Rest ${LIFT_GOAL_INFO[goal].rest}.`} Log ramp-up sets as warm-ups.
          </p>
          {purpose && <p>Why this slot: {purpose}</p>}
        </div>
      )}
    </button>
  );
}
