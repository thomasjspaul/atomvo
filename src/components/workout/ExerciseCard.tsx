import { useState } from "react";
import type { WorkoutExercise } from "../../types";
import { SetEditor } from "./SetEditor";
import { LastTimePanel } from "./LastTimePanel";
import { TodaysAimPanel } from "./TodaysAimPanel";
import { CoachPanel } from "./CoachPanel";
import { AlternativesSheet } from "./AlternativesSheet";
import { SlotExerciseSheet } from "./SlotExerciseSheet";
import { calendarDate } from "../../lib/format";
import { todayISO } from "../../lib/day";
import { howToUrl } from "../../lib/workout";
import {
  useAddSet,
  useDeleteSessionExercise,
  usePatchSessionExercise,
  useSetWeightOff,
} from "../../lib/queries";

export function ExerciseCard({
  sessionId,
  exercise,
  imperial,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  addedNames = [],
  coach = false,
}: {
  /** Offer between-sets AI coaching (only while the workout is in progress). */
  coach?: boolean;
  addedNames?: string[];
  sessionId: string;
  exercise: WorkoutExercise;
  imperial: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}) {
  const addSet = useAddSet();
  const removeExercise = useDeleteSessionExercise();
  const patchExercise = usePatchSessionExercise();
  const setOff = useSetWeightOff();
  // Show the tap at once; the server's answer also brings the matching "last time".
  const weightOff = setOff.isPending ? setOff.variables.weight_off : exercise.weight_off;
  const [menuOpen, setMenuOpen] = useState(false);
  const [altOpen, setAltOpen] = useState(false);
  const [slotOpen, setSlotOpen] = useState(false);
  const pending = exercise.slot_pending;
  const choose = (p: { name: string; catalog_id: string | null }) =>
    patchExercise.mutate({ sessionId, exId: exercise.id, name: p.name, catalog_id: p.catalog_id });

  const prevSet =
    [...exercise.sets].reverse().find((s) => !s.is_warmup) ?? exercise.sets.at(-1) ?? null;

  const addBlankSet = () =>
    addSet.mutate({
      sessionId,
      exId: exercise.id,
      weight_kg: prevSet?.weight_kg ?? null,
      reps: prevSet?.reps ?? null,
    });

  const copyLast = () => {
    for (const s of exercise.last?.sets.filter((x) => !x.is_warmup) ?? []) {
      addSet.mutate({
        sessionId,
        exId: exercise.id,
        weight_kg: s.weight_kg,
        reps: s.reps,
        rpe: s.rpe,
      });
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {exercise.slot && !pending && (
            <div className="text-[10px] uppercase text-[var(--text-dim)]">
              {exercise.slot.label}
              {exercise.slot.optional && " · optional"}
            </div>
          )}
          <div className="text-sm font-semibold">{exercise.name}</div>
          {pending && (
            <div className="text-[10px] uppercase text-[var(--text-dim)]">
              {exercise.slot?.optional
                ? "Optional · if you have time"
                : "Key · choose an exercise"}
            </div>
          )}
          <div className="mt-0.5 flex flex-wrap gap-1.5 text-[10px] text-[var(--text-dim)]">
            {exercise.primary_muscle && (
              <span className="rounded-full bg-[var(--surface-2)] px-1.5 py-px font-medium text-[var(--text)]">
                {exercise.primary_muscle}
              </span>
            )}
            {exercise.secondary_muscles.length > 0 && (
              <span className="py-px">+ {exercise.secondary_muscles.join(", ")}</span>
            )}
            {!exercise.catalog_id && <span className="py-px">custom</span>}
            {exercise.target_sets != null && (
              <span>
                target {exercise.target_sets}
                {exercise.target_reps ? ` × ${exercise.target_reps}` : ""}
              </span>
            )}
          </div>
          {exercise.description && (
            <p className="mt-1 text-[11px] leading-snug text-[var(--text-dim)]">
              {exercise.description}
            </p>
          )}
        </div>
        <div className="relative flex-none">
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className="px-2 text-lg leading-none text-[var(--text-dim)]"
            aria-label="Exercise options"
          >
            ⋯
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1 text-sm shadow-lg">
                {!pending && (
                  <a
                    href={howToUrl(exercise.howto_query || exercise.name)}
                    target="_blank"
                    rel="noreferrer"
                    className="block px-3 py-1.5"
                    onClick={() => setMenuOpen(false)}
                  >
                    How to →
                  </a>
                )}
                <button
                  className="block w-full px-3 py-1.5 text-left"
                  onClick={() => {
                    setMenuOpen(false);
                    if (exercise.slot) setSlotOpen(true);
                    else setAltOpen(true);
                  }}
                >
                  {pending ? "Choose exercise" : "Swap exercise"}
                </button>
                <button
                  className="block w-full px-3 py-1.5 text-left disabled:opacity-40"
                  disabled={!canMoveUp}
                  onClick={() => {
                    setMenuOpen(false);
                    onMoveUp();
                  }}
                >
                  Move up
                </button>
                <button
                  className="block w-full px-3 py-1.5 text-left disabled:opacity-40"
                  disabled={!canMoveDown}
                  onClick={() => {
                    setMenuOpen(false);
                    onMoveDown();
                  }}
                >
                  Move down
                </button>
                <button
                  className="block w-full px-3 py-1.5 text-left text-[var(--warn)]"
                  onClick={() => {
                    setMenuOpen(false);
                    removeExercise.mutate({ sessionId, exId: exercise.id });
                  }}
                >
                  Remove
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {pending ? (
        <div className="mt-2 space-y-1.5">
          {exercise.slot_last && (
            <button
              onClick={() => choose(exercise.slot_last!)}
              disabled={patchExercise.isPending}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-left text-sm"
            >
              <span className="min-w-0 truncate">Same as last time: {exercise.slot_last.name}</span>
              <span className="flex-none text-[11px] text-[var(--text-dim)]">
                {calendarDate(exercise.slot_last.tracking_date, todayISO())}
              </span>
            </button>
          )}
          <button
            onClick={() => setSlotOpen(true)}
            className="w-full rounded-lg border border-[var(--pro)] py-2 text-sm font-medium"
          >
            Choose exercise
          </button>
        </div>
      ) : (
        <>
          <div className="mt-2">
            <TodaysAimPanel exercise={exercise} imperial={imperial} />
          </div>
          <div className="mt-1.5">
            <LastTimePanel
              last={exercise.last}
              imperial={imperial}
              weightOff={exercise.weight_off}
              machine={exercise.machine}
              onCopy={copyLast}
            />
          </div>

          <div className="mt-2 space-y-1.5">
            {exercise.sets.map((s) => (
              <SetEditor key={s.id} sessionId={sessionId} set={s} imperial={imperial} />
            ))}
          </div>

          <button
            onClick={addBlankSet}
            disabled={addSet.isPending}
            className="mt-2 w-full rounded-lg border border-dashed border-[var(--border)] py-1.5 text-xs text-[var(--text-dim)]"
          >
            ＋ Add set
          </button>
          <label className="mt-2 flex items-start gap-2 px-0.5 text-xs text-[var(--text-dim)]">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={weightOff}
              disabled={setOff.isPending}
              onChange={(e) =>
                setOff.mutate({ sessionId, exId: exercise.id, weight_off: e.target.checked })
              }
            />
            <span>
              Weight feels off on this machine
              {weightOff && (
                <span className="block text-[11px]">
                  Today’s sets won’t count toward strength trends or records, and are only compared
                  with {exercise.machine ? "this same machine" : "other sets marked this way"}.
                </span>
              )}
            </span>
          </label>
          {weightOff && (
            <MachineName
              key={exercise.machine ?? ""}
              current={exercise.machine}
              known={exercise.machines}
              disabled={setOff.isPending}
              onSave={(machine) =>
                setOff.mutate({ sessionId, exId: exercise.id, weight_off: true, machine })
              }
            />
          )}
          {setOff.isError && (
            <p className="px-0.5 text-[11px] text-[var(--warn)]">
              Couldn’t save that: {setOff.error.message}
            </p>
          )}
          {coach && <CoachPanel sessionId={sessionId} exercise={exercise} imperial={imperial} />}
        </>
      )}

      {slotOpen && exercise.slot && (
        <SlotExerciseSheet
          exercise={exercise}
          addedNames={addedNames}
          onClose={() => setSlotOpen(false)}
          onPick={choose}
        />
      )}

      {altOpen && (
        <AlternativesSheet
          exerciseName={exercise.name}
          catalogId={exercise.catalog_id}
          alternatives={exercise.alternatives}
          onClose={() => setAltOpen(false)}
          onSwap={(alt) => {
            patchExercise.mutate({
              sessionId,
              exId: exercise.id,
              name: alt.name,
              catalog_id: alt.catalog_id,
            });
            setAltOpen(false);
          }}
        />
      )}
    </div>
  );
}

/** Optional name for a machine that feels off: tap one used before, or type a new one. */
function MachineName({
  current,
  known,
  disabled,
  onSave,
}: {
  current: string | null;
  known: string[];
  disabled: boolean;
  onSave: (name: string | null) => void;
}) {
  const [name, setName] = useState(current ?? "");
  const save = () => {
    const v = name.trim();
    if (v !== (current ?? "")) onSave(v || null);
  };
  const others = known.filter((k) => k.toLowerCase() !== current?.toLowerCase());
  return (
    <div className="mt-1.5 space-y-1.5 pl-6">
      {others.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {others.map((k) => (
            <button
              key={k}
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()} // keep a half-typed name from saving first
              onClick={() => onSave(k)}
              className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs"
            >
              {k}
            </button>
          ))}
        </div>
      )}
      <input
        value={name}
        maxLength={60}
        disabled={disabled}
        enterKeyHint="done"
        aria-label="Machine name"
        placeholder="Name this machine (optional)"
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--pro)]"
      />
    </div>
  );
}
