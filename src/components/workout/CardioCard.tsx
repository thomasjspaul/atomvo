import { useState } from "react";
import type { CardioSession, CardioSummary, CardioWeek } from "../../types";
import { useCardio } from "../../lib/queries";
import { calendarDate } from "../../lib/format";
import { Card } from "../ui";

const LEG_TARGETS = new Set(["quads", "hamstrings", "glutes"]);
const LEG_WINDOW_H = 24;

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

function weekLine(w: CardioWeek, current: boolean): string {
  const parts = [
    `${w.cardio_minutes} min cardio`,
    `${w.cardio_sessions} session${w.cardio_sessions === 1 ? "" : "s"}`,
    `${w.hard_minutes} hard min`,
  ];
  if (w.avg_strain != null) parts.push(`avg strain ${w.avg_strain}`);
  const extra = [
    w.lifting_sessions
      ? `lifting ${w.lifting_sessions}×${w.lifting_avg_strain != null ? ` (strain ${w.lifting_avg_strain})` : ""}`
      : null,
    w.other_minutes ? `${w.other_minutes} min other activity` : null,
  ].filter(Boolean);
  return `${current ? "This week" : `Week of ${shortDate(w.week_start)}`}: ${parts.join(" · ")}${
    extra.length ? ` · ${extra.join(" · ")}` : ""
  }`;
}

/** Weekly cardio minutes, one bar per week (current week last), tap a bar for its numbers. */
function WeeklyBars({
  weeks,
  selected,
  onSelect,
}: {
  weeks: CardioWeek[];
  selected: number;
  onSelect: (i: number) => void;
}) {
  const max = Math.max(30, ...weeks.map((w) => w.cardio_minutes));
  const H = 64;
  return (
    <div>
      <div
        className="flex items-end gap-[2px] border-b border-[var(--border)]"
        style={{ height: H + 14 }}
        role="list"
        aria-label="Cardio minutes per week"
      >
        {weeks.map((w, i) => {
          const h = w.cardio_minutes ? Math.max(3, Math.round((w.cardio_minutes / max) * H)) : 0;
          const isSel = i === selected;
          const isLast = i === weeks.length - 1;
          return (
            <button
              key={w.week_start}
              type="button"
              role="listitem"
              onClick={() => onSelect(i)}
              title={`${shortDate(w.week_start)}: ${w.cardio_minutes} min`}
              aria-label={`Week of ${shortDate(w.week_start)}: ${w.cardio_minutes} minutes of cardio`}
              className="flex h-full flex-1 flex-col items-center justify-end"
            >
              {(isSel || isLast) && (
                <span className="mb-0.5 text-[10px] tabular-nums text-[var(--text)]">
                  {w.cardio_minutes}
                </span>
              )}
              <span
                className="w-full max-w-[22px] rounded-t-[4px]"
                style={{
                  height: h,
                  background: "var(--cardio)",
                  opacity: isSel ? 1 : 0.55,
                }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] text-[var(--text-dim)]">
        <span>{shortDate(weeks[0].week_start)}</span>
        <span>this week</span>
      </div>
    </div>
  );
}

function SessionRow({ s, today }: { s: CardioSession; today: string }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="min-w-0 truncate">
        <span className="text-[var(--text-dim)]">{calendarDate(s.date, today)}</span> ·{" "}
        {s.activity} · {s.minutes} min
      </span>
      <span className="flex-none tabular-nums text-[var(--text-dim)]">
        {s.strain != null && `strain ${s.strain}`}
        {s.hard && (
          <span className="ml-1 rounded bg-[var(--surface-2)] px-1 text-[9px] font-semibold uppercase text-[var(--warn)]">
            hard
          </span>
        )}
      </span>
    </div>
  );
}

/** Gym tab: weekly cardio from Whoop. Hidden until there is any Whoop workout data. */
export function CardioCard() {
  const q = useCardio();
  const d = q.data;
  const [sel, setSel] = useState<number | null>(null);
  if (!d?.has_data) return null;
  const i = sel ?? d.weeks.length - 1;
  const cur = d.weeks[d.weeks.length - 1];
  return (
    <Card className="space-y-2 text-sm">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Cardio</h2>
        <span className="text-[10px] text-[var(--text-dim)]">from Whoop</span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{cur.cardio_minutes}</span>
        <span className="text-[11px] text-[var(--text-dim)]">
          min this week · {cur.cardio_sessions} session{cur.cardio_sessions === 1 ? "" : "s"} ·{" "}
          {cur.hard_minutes} hard min
        </span>
      </div>
      <WeeklyBars weeks={d.weeks} selected={i} onSelect={setSel} />
      <p className="text-[11px] leading-snug text-[var(--text-dim)]">
        {weekLine(d.weeks[i], i === d.weeks.length - 1)}
      </p>
      {d.recent.length > 0 && (
        <div className="space-y-0.5 border-t border-[var(--border)] pt-1.5">
          {d.recent.slice(0, 4).map((s) => (
            <SessionRow key={s.started_at} s={s} today={d.today} />
          ))}
        </div>
      )}
      <p className="text-[10px] leading-snug text-[var(--text-dim)]">
        Hard = strain 12+ or 10+ min in heart-rate zones 4–5. Walking, hiking and cycling count as
        cardio; lifting, chores and yoga don't. Easy cardio barely affects muscle gain; keep hard
        sessions away from leg days.
      </p>
    </Card>
  );
}

/** Hours since a session ended, if it was hard cardio within the leg-day window. */
function recentHard(d: CardioSummary | undefined): { s: CardioSession; hours: number } | null {
  const s = d?.last_hard;
  if (!s) return null;
  const hours = (Date.now() - Date.parse(s.ended_at)) / 3_600_000;
  return hours >= 0 && hours <= LEG_WINDOW_H ? { s, hours: Math.max(1, Math.round(hours)) } : null;
}

export const isLegTargets = (targets: string[] | undefined | null) =>
  (targets ?? []).some((t) => LEG_TARGETS.has(t));

/** Shown on a leg workout when hard cardio ended within the last 24 h. */
export function LegDayCardioFlag({ compact = false }: { compact?: boolean }) {
  const q = useCardio();
  const r = recentHard(q.data);
  if (!r) return null;
  const { s, hours } = r;
  const what = `${s.activity}${s.strain != null ? `, strain ${s.strain}` : ""}${
    s.hard_minutes ? `, ${s.hard_minutes} min in zones 4–5` : ""
  }`;
  return (
    <div className="rounded-lg border border-[var(--warn)] px-2.5 py-1.5 text-[11px] leading-snug">
      <span className="font-semibold text-[var(--warn)]">Hard cardio {hours} h ago</span>{" "}
      <span className="text-[var(--text-dim)]">
        ({what}).{" "}
        {compact
          ? "Legs may be tired today."
          : "Legs may be tired: if lifts feel heavy, keep the weight and beat reps instead of adding load."}
      </span>
    </div>
  );
}
