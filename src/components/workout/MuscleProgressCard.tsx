import { useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, Spinner } from "../ui";
import { useMuscleProgress, type InsightRange } from "../../lib/queries";
import { capitalize } from "../../lib/workout";
import { muscleRows, type MuscleRow } from "../../lib/strength";

const RANGES: { key: InsightRange; label: string }[] = [
  { key: "90", label: "90d" },
  { key: "180", label: "6mo" },
  { key: "365", label: "1y" },
];
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`;
const fmtWeek = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/**
 * Strength and weekly sets per muscle group. Every exercise for a muscle counts, so
 * rotating between presses or rows doesn't break the trend the way one lift's chart does.
 */
export function MuscleProgressCard() {
  const [range, setRange] = useState<InsightRange>("90");
  const [open, setOpen] = useState<string | null>(null);
  const q = useMuscleProgress(range);
  const rows = useMemo(() => (q.data ? muscleRows(q.data) : []), [q.data]);
  const maxSets = Math.max(1, ...rows.map((r) => r.setsPerWeek));

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Progress by muscle</h2>
        <div className="flex gap-1 rounded-lg bg-[var(--surface-2)] p-0.5 text-[11px]">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`rounded px-2 py-0.5 ${
                range === r.key ? "bg-[var(--surface)] font-medium" : "text-[var(--text-dim)]"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {q.isError && !q.data ? (
        <p className="text-xs text-[var(--warn)]">{(q.error as Error).message}</p>
      ) : !q.data ? (
        <div className="py-6 text-center">
          <Spinner />
        </div>
      ) : rows.length === 0 ? (
        <p className="text-xs text-[var(--text-dim)]">No finished workouts in this range.</p>
      ) : (
        <>
          <div>
            <div className="flex gap-2 pb-1 text-[10px] uppercase text-[var(--text-dim)]">
              <span className="w-20 flex-none">Muscle</span>
              <span className="flex-1">Sets a week, last 4 weeks</span>
              <span className="w-16 flex-none text-right">Strength</span>
            </div>
            {rows.map((r) => (
              <div key={r.muscle} className="border-t border-[var(--border)]">
                <button
                  onClick={() => setOpen(open === r.muscle ? null : r.muscle)}
                  aria-expanded={open === r.muscle}
                  className="flex w-full items-center gap-2 py-2 text-left"
                >
                  <span className="w-20 flex-none text-xs">{capitalize(r.muscle)}</span>
                  <span className="flex flex-1 items-center gap-2">
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <span
                        className="block h-full rounded-full bg-[var(--pro)]"
                        style={{ width: `${(r.setsPerWeek / maxSets) * 100}%` }}
                      />
                    </span>
                    <span className="w-7 flex-none text-right text-xs tabular-nums">
                      {r.setsPerWeek.toFixed(1)}
                    </span>
                  </span>
                  <span
                    className="w-16 flex-none whitespace-nowrap text-right text-xs font-medium tabular-nums"
                    style={{
                      color:
                        r.change == null
                          ? "var(--text-dim)"
                          : r.change >= 0
                            ? "var(--good)"
                            : "var(--warn)",
                    }}
                  >
                    {r.change == null ? "—" : signed(r.change)} {open === r.muscle ? "▾" : "▸"}
                  </span>
                </button>
                {open === r.muscle && <MuscleDetail row={r} />}
              </div>
            ))}
          </div>
          <p className="text-[11px] leading-snug text-[var(--text-dim)]">
            Strength compares each exercise with its own previous session, then averages across the
            muscle, so swapping exercises doesn’t skew it. “—” means not enough repeats yet: it
            needs lifts repeated over at least 3 different weeks. Sets count toward an exercise’s
            main muscle only.
          </p>
        </>
      )}
    </Card>
  );
}

function MuscleDetail({ row }: { row: MuscleRow }) {
  const data = row.weeks.map((w) => ({ ...w, label: fmtWeek(w.week) }));
  const hasStrength = row.weeks.filter((w) => w.strength != null).length > 1;
  return (
    <div className="space-y-2 pb-3">
      <ResponsiveContainer width="100%" height={140}>
        <ComposedChart data={data} margin={{ top: 6, right: 0, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--text-dim)" }} interval="preserveStartEnd" />
          <YAxis yAxisId="sets" allowDecimals={false} width={24} tick={{ fontSize: 10, fill: "var(--text-dim)" }} />
          {hasStrength && (
            <YAxis yAxisId="strength" orientation="right" unit="%" width={36} tick={{ fontSize: 10, fill: "var(--text-dim)" }} />
          )}
          <Tooltip
            contentStyle={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              fontSize: 12,
            }}
            formatter={(v, name) => [
              name === "strength" ? `${Number(v) >= 0 ? "+" : ""}${v}%` : `${v}`,
              name,
            ]}
          />
          <Bar yAxisId="sets" name="sets" dataKey="sets" fill="var(--border)" radius={[3, 3, 0, 0]} />
          {hasStrength && (
            <Line
              yAxisId="strength"
              name="strength"
              dataKey="strength"
              stroke="var(--pro)"
              strokeWidth={2}
              dot={{ r: 2 }}
              connectNulls
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
      <p className="text-[11px] text-[var(--text-dim)]">
        Bars: working sets each week.{hasStrength && " Line: strength, % since the start."}
      </p>
      <div className="space-y-0.5 text-xs">
        {row.lifts.map((l) => (
          <div key={l.name} className="flex justify-between gap-2">
            <span className="min-w-0 truncate">
              {capitalize(l.name)}{" "}
              <span className="text-[var(--text-dim)]">
                · {l.sessions} session{l.sessions === 1 ? "" : "s"}
              </span>
            </span>
            <span
              className="flex-none tabular-nums"
              style={{ color: l.pct == null ? "var(--text-dim)" : l.pct >= 0 ? "var(--good)" : "var(--warn)" }}
            >
              {l.pct == null ? "—" : signed(l.pct)}
            </span>
          </div>
        ))}
        {row.lifts.length === 0 && (
          <p className="text-[var(--text-dim)]">
            No weighted sets of 12 reps or fewer here, so there’s no strength estimate.
          </p>
        )}
      </div>
    </div>
  );
}
