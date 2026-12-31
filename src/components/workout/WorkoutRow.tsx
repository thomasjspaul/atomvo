import type { WorkoutSessionSummary } from "../../types";
import { calendarDate } from "../../lib/format";
import { todayISO } from "../../lib/day";
import { basedOn } from "../../lib/workout";

/** One finished workout in a list: name, date and the baseline it was based on. */
export function WorkoutRow({
  session: s,
  onOpen,
}: {
  session: Pick<
    WorkoutSessionSummary,
    "title" | "tracking_date" | "template_name" | "exercise_count" | "set_count"
  >;
  onOpen: () => void;
}) {
  return (
    <button
      onClick={onOpen}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left"
    >
      <div className="min-w-0">
        <div className="text-sm font-medium">{s.title || "Workout"}</div>
        <div className="text-[11px] text-[var(--text-dim)]">
          {calendarDate(s.tracking_date, todayISO())}
          {basedOn(s)}
        </div>
      </div>
      <span className="flex-none text-[11px] text-[var(--text-dim)]">
        {s.exercise_count} ex · {s.set_count} sets
      </span>
    </button>
  );
}
