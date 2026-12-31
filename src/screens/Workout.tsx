import { useState } from "react";
import { Screen } from "../App";
import { Button, Card, Sheet, Spinner } from "../components/ui";
import {
  useActiveWorkout,
  useSettings,
  useStartTemplate,
  useStartWorkout,
  useWorkoutHistory,
  useWorkoutSession,
  useWorkoutTemplates,
} from "../lib/queries";
import { ActiveSessionView } from "../components/workout/ActiveSessionView";
import { WorkoutSessionView } from "../components/workout/WorkoutSessionView";
import { UnitToggle } from "../components/workout/UnitToggle";
import { WorkoutRow } from "../components/workout/WorkoutRow";
import { EditSessionView } from "../components/workout/EditSessionView";
import { CardioCard, LegDayCardioFlag, isLegTargets } from "../components/workout/CardioCard";
import { calendarDate } from "../lib/format";
import { todayISO } from "../lib/day";
import { groupTemplateItems } from "../lib/workout";
import type { WorkoutTemplate, WorkoutTemplateItem } from "../types";

/** A baseline that trains legs: a quad/hamstring/glute slot, or "Lower"/"Leg" in its name. */
const isLegBaseline = (t: WorkoutTemplate) =>
  /\b(lower|legs?)\b/i.test(t.name) || t.items.some((it) => isLegTargets(it.slot?.targets));

/** "4 exercises · 2 muscle slots" — alternatives don't count as extra exercises. */
function slotCountLabel(items: WorkoutTemplateItem[]): string {
  const slots = groupTemplateItems(items);
  const muscle = slots.filter((x) => x.primary.slot);
  const optional = muscle.filter((x) => x.primary.slot?.optional).length;
  const key = muscle.length - optional;
  const fixed = slots.length - muscle.length;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return (
    [
      fixed && plural(fixed, "exercise"),
      key && `${key} key muscle group${key === 1 ? "" : "s"}`,
      optional && `${optional} optional`,
    ]
      .filter(Boolean)
      .join(" · ") || "Empty"
  );
}

export function Workout() {
  const active = useActiveWorkout();
  const settings = useSettings();
  const imperial = (settings.data?.settings.units ?? "imperial") === "imperial";

  return (
    <Screen title="Gym">
      {active.isLoading ? (
        <div className="py-10 text-center text-[var(--text-dim)]">
          <Spinner />
        </div>
      ) : active.data?.session ? (
        <ActiveSessionView session={active.data.session} imperial={imperial} />
      ) : (
        <StartView imperial={imperial} />
      )}
    </Screen>
  );
}

function StartView({ imperial }: { imperial: boolean }) {
  const start = useStartWorkout();
  const startTemplate = useStartTemplate();
  const templates = useWorkoutTemplates();
  const history = useWorkoutHistory(undefined, undefined, 8);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const today = todayISO();
  // Defaults to today; pick an earlier day to log a workout after the fact.
  const [date, setDate] = useState(today);
  const tracking_date = date && date <= today ? date : today;
  // Starts on the Settings units; switch when today's gym uses the other one.
  const [picked, setPicked] = useState<"imperial" | "metric" | null>(null);
  const units = picked ?? (imperial ? "imperial" : "metric");

  return (
    <div className="space-y-4">
      <Card className="space-y-2">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="text-xs font-medium text-[var(--text-dim)]">Date</span>
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-right outline-none"
          />
        </label>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-[var(--text-dim)]">Weights in</span>
          <UnitToggle units={units} onChange={setPicked} />
        </div>
        <Button
          className="w-full"
          disabled={start.isPending}
          onClick={() => start.mutate({ tracking_date, units })}
        >
          {start.isPending ? (
            <Spinner />
          ) : tracking_date === today ? (
            "Start workout"
          ) : (
            `Log workout for ${calendarDate(tracking_date, today)}`
          )}
        </Button>
      </Card>

      {(templates.data?.templates.length ?? 0) > 0 && (
        <div>
          <div className="mb-2 text-xs font-semibold uppercase text-[var(--text-dim)]">
            Baseline workouts
          </div>
          <div className="space-y-2">
            {templates.data!.templates.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
              >
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{t.name}</div>
                  <div className="text-[11px] text-[var(--text-dim)]">
                    {slotCountLabel(t.items)}
                  </div>
                </div>
                <Button
                  variant="subtle"
                  disabled={startTemplate.isPending}
                  onClick={() =>
                    startTemplate.mutate({ templateId: t.id, tracking_date, units })
                  }
                >
                  Start
                </Button>
              </div>
              {isLegBaseline(t) && tracking_date === today && (
                <div className="mt-2">
                  <LegDayCardioFlag compact />
                </div>
              )}
              </div>
            ))}
          </div>
        </div>
      )}

      <CardioCard />

      <div>
        <div className="mb-2 text-xs font-semibold uppercase text-[var(--text-dim)]">
          Recent workouts
        </div>
        {history.data?.sessions.length ? (
          <div className="space-y-2">
            {history.data.sessions.map((s) => (
              <WorkoutRow key={s.id} session={s} onOpen={() => setViewingId(s.id)} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--text-dim)]">No finished workouts yet.</p>
        )}
      </div>

      {viewingId && (
        <SessionViewSheet
          sessionId={viewingId}
          imperial={imperial}
          onClose={() => setViewingId(null)}
        />
      )}
    </div>
  );
}

function SessionViewSheet({
  sessionId,
  imperial,
  onClose,
}: {
  sessionId: string;
  imperial: boolean;
  onClose: () => void;
}) {
  const q = useWorkoutSession(sessionId);
  const [editing, setEditing] = useState(false);
  return (
    <Sheet open onClose={onClose} title="Workout">
      {q.isLoading || !q.data ? (
        <div className="py-6 text-center">
          <Spinner />
        </div>
      ) : editing ? (
        <EditSessionView
          session={q.data}
          imperial={imperial}
          onDone={() => setEditing(false)}
          onDeleted={onClose}
        />
      ) : (
        <WorkoutSessionView
          session={q.data}
          imperial={imperial}
          onEdit={() => setEditing(true)}
        />
      )}
    </Sheet>
  );
}
