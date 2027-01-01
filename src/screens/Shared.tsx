import { useEffect, useMemo, useState } from "react";
import { Card, EmptyState, Sheet, Spinner } from "../components/ui";
import { WhenVisible } from "../components/WhenVisible";
import { WorkoutRow } from "../components/workout/WorkoutRow";
import { WorkoutSessionView } from "../components/workout/WorkoutSessionView";
import { StrengthVsWeightCard } from "../components/workout/StrengthVsWeightCard";
import { MuscleProgressCard } from "../components/workout/MuscleProgressCard";
import { MuscleBalanceCard } from "../components/workout/MuscleBalanceCard";
import { CardioProgressCard } from "../components/workout/CardioCard";
import { GymSourceContext } from "../lib/gymSource";
import { useSharedInfo, useSharedWorkout, useSharedWorkouts } from "../lib/queries";

const PAGE = 30;

/** What a trainer sees at /share/<token>: read-only, no login, no app navigation. */
export function Shared({ token }: { token: string }) {
  const [tab, setTab] = useState<"workouts" | "progress">("workouts");
  const info = useSharedInfo(token);
  const source = useMemo(() => ({ base: `/api/share/${token}`, shared: true }), [token]);

  useEffect(() => {
    document.title = "Workout log";
  }, []);

  if (info.isError)
    return (
      <Frame>
        <EmptyState>{(info.error as Error).message}</EmptyState>
      </Frame>
    );
  if (!info.data)
    return (
      <Frame>
        <div className="py-10 text-center">
          <Spinner />
        </div>
      </Frame>
    );

  return (
    <GymSourceContext.Provider value={source}>
      <Frame>
        <div className="mb-4 flex gap-1 rounded-xl bg-[var(--surface-2)] p-1 text-sm">
          {(["workouts", "progress"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              aria-pressed={tab === t}
              className={`flex-1 rounded-lg py-1.5 capitalize ${
                tab === t ? "bg-[var(--surface)] font-medium" : "text-[var(--text-dim)]"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === "workouts" ? (
          <Workouts token={token} imperial={info.data.units === "imperial"} />
        ) : (
          <div className="space-y-4">
            <WhenVisible minHeight={480}>
              <StrengthVsWeightCard />
            </WhenVisible>
            <WhenVisible minHeight={420}>
              <MuscleProgressCard />
            </WhenVisible>
            <WhenVisible minHeight={340}>
              <MuscleBalanceCard />
            </WhenVisible>
            <WhenVisible minHeight={340}>
              <CardioProgressCard />
            </WhenVisible>
          </div>
        )}
      </Frame>
    </GymSourceContext.Provider>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-full max-w-md px-4 pb-10 pt-safe">
      <h1 className="mb-3 mt-3 text-xl font-semibold">Workout log</h1>
      {children}
    </main>
  );
}

function Workouts({ token, imperial }: { token: string; imperial: boolean }) {
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useSharedWorkouts(token, limit);
  const detail = useSharedWorkout(token, openId);
  const sessions = q.data?.sessions ?? [];

  if (q.isError) return <EmptyState>{(q.error as Error).message}</EmptyState>;
  if (!q.data)
    return (
      <div className="py-10 text-center">
        <Spinner />
      </div>
    );
  if (!sessions.length) return <EmptyState>No finished workouts yet.</EmptyState>;

  return (
    <div className="space-y-2">
      {sessions.map((s) => (
        <WorkoutRow key={s.id} session={s} onOpen={() => setOpenId(s.id)} />
      ))}
      {sessions.length === limit && limit < 200 && (
        <button
          onClick={() => setLimit((n) => n + PAGE)}
          disabled={q.isFetching}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs"
        >
          {q.isFetching ? "Loading…" : "Show older workouts"}
        </button>
      )}
      <Sheet open={openId != null} onClose={() => setOpenId(null)} title="Workout">
        {detail.isError ? (
          <Card>{(detail.error as Error).message}</Card>
        ) : detail.data ? (
          <WorkoutSessionView session={detail.data} imperial={imperial} />
        ) : (
          <div className="py-6 text-center">
            <Spinner />
          </div>
        )}
      </Sheet>
    </div>
  );
}
