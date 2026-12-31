import type { WorkoutSession } from "../../types";

/** lb | kg switch for one workout. */
export function UnitToggle({
  units,
  onChange,
}: {
  units: "imperial" | "metric";
  onChange: (u: NonNullable<WorkoutSession["units"]>) => void;
}) {
  return (
    <div className="flex flex-none gap-0.5 rounded-lg bg-[var(--surface-2)] p-0.5 text-xs" role="group" aria-label="Weight units">
      {(["imperial", "metric"] as const).map((u) => (
        <button
          key={u}
          type="button"
          aria-pressed={units === u}
          onClick={() => units !== u && onChange(u)}
          className={`rounded-md px-3 py-1 ${
            units === u ? "bg-[var(--pro)] font-semibold text-black" : "text-[var(--text-dim)]"
          }`}
        >
          {u === "imperial" ? "lb" : "kg"}
        </button>
      ))}
    </div>
  );
}
