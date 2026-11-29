import { useMemo, useState } from "react";
import { Select, Sheet, Spinner, TextInput } from "../ui";
import { scrollFieldIntoView } from "../../lib/dom";
import { calendarDate } from "../../lib/format";
import { todayISO } from "../../lib/day";
import { EQUIPMENT, capitalize, normalizeExerciseName, searchExerciseCatalog } from "../../lib/workout";
import { slotMatches, useTaggedCatalog, type TaggedExercise } from "../../lib/slots";
import { movementLabel, movementPurpose, targetLabel } from "../../../shared/muscles";
import type { WorkoutExercise } from "../../types";

type Pick = { name: string; catalog_id: string | null };

/** Choose the exercise for a muscle slot, from what fits the slot's muscles and movements. */
export function SlotExerciseSheet({
  exercise,
  addedNames,
  onClose,
  onPick,
}: {
  exercise: WorkoutExercise;
  addedNames: string[];
  onClose: () => void;
  onPick: (p: Pick) => void;
}) {
  const slot = exercise.slot!;
  const [query, setQuery] = useState("");
  const [equipment, setEquipment] = useState("");
  const { exercises, isLoading } = useTaggedCatalog();
  const today = todayISO();

  const matches = useMemo(() => slotMatches(exercises, slot), [exercises, slot]);
  const typed = query.trim();
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);

  // Only offer equipment that some matching exercise actually uses.
  const equipmentOptions = EQUIPMENT.filter((q) => matches.some((e) => e.equipment === q));

  const fits = (e: TaggedExercise) =>
    (!equipment || e.equipment === equipment) &&
    (typed.length < 2 || searchExerciseCatalog([e], typed).length > 0);
  const shown = matches.filter(fits);

  // Typed something outside the slot? Offer the rest of the catalog too.
  const shownIds = new Set(shown.map((e) => e.id));
  const others =
    typed.length >= 2
      ? searchExerciseCatalog(exercises, typed, {
          equipment: equipment || null,
          limit: 10,
        }).filter((e) => !shownIds.has(e.id))
      : [];

  const added = new Set(addedNames.map((n) => n.toLowerCase()));
  const current = exercise.slot_pending ? null : exercise.name.toLowerCase();

  const suggestions: Pick[] = exercise.alternatives
    .filter((a) => a.source === "plan")
    .map((a) => ({ name: a.name, catalog_id: a.catalog_id }));
  const last = exercise.slot_last;

  const meta = (p: Pick) => {
    const e = p.catalog_id ? byId.get(p.catalog_id) : undefined;
    return [
      e?.equipment && capitalize(e.equipment),
      e?.last_done && calendarDate(e.last_done, today),
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const row = (p: Pick, key: string, note?: string) => {
    const lower = p.name.toLowerCase();
    const isCurrent = lower === current;
    const done = !isCurrent && added.has(lower);
    return (
      <button
        key={key}
        disabled={isCurrent}
        onClick={() => {
          onPick(p);
          onClose();
        }}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-[var(--surface)] px-3.5 py-3 text-left text-base active:brightness-95 ${
          isCurrent ? "border-[var(--pro)]" : "border-[var(--border)]"
        } ${done ? "opacity-50" : ""}`}
      >
        <span className="min-w-0 truncate">
          {done && "✓ "}
          {p.name}
        </span>
        <span className="flex-none text-right text-xs text-[var(--text-dim)]">
          {isCurrent ? "current" : note ?? meta(p)}
        </span>
      </button>
    );
  };

  const fromCatalog = (e: { id: string; name: string }): Pick => ({ name: e.name, catalog_id: e.id });
  const typedNorm = normalizeExerciseName(typed);
  const exactShown = [...shown, ...others].some((e) => e.norm === typedNorm);

  return (
    <Sheet open onClose={onClose} title={slot.label}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1">
          {slot.targets.map((id) => (
            <span key={id} className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[11px]">
              {targetLabel(id)}
            </span>
          ))}
          {slot.movements.map((id) => (
            <span
              key={id}
              className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] italic"
            >
              {movementLabel(id)}
            </span>
          ))}
        </div>

        {slot.movements.length > 0 && (
          <p className="text-[11px] leading-snug text-[var(--text-dim)]">
            {slot.movements.map((id) => movementPurpose(id)).join(" ")}
          </p>
        )}

        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <TextInput
              placeholder="Search…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={scrollFieldIntoView}
            />
          </div>
          <div className="w-36 flex-none">
            <Select
              aria-label="Equipment"
              value={equipment}
              onChange={(e) => setEquipment(e.target.value)}
            >
              <option value="">Any equipment</option>
              {equipmentOptions.map((q) => (
                <option key={q} value={q}>
                  {capitalize(q)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {isLoading && (
          <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-dim)]">
            <Spinner className="h-3 w-3" /> Loading exercises…
          </p>
        )}

        {typed.length < 2 && !equipment && (last || suggestions.length > 0) && (
          <div className="space-y-1.5">
            {last && (
              <>
                <div className="text-[11px] font-medium uppercase text-[var(--text-dim)]">
                  Last time
                </div>
                {row(last, "last", calendarDate(last.tracking_date, today))}
              </>
            )}
            {suggestions.length > 0 && (
              <>
                <div className="pt-1 text-[11px] font-medium uppercase text-[var(--text-dim)]">
                  Your picks
                </div>
                {suggestions.map((p, i) => row(p, `s-${i}`))}
              </>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium uppercase text-[var(--text-dim)]">
            {shown.length} matching exercise{shown.length === 1 ? "" : "s"}
            <span className="font-normal normal-case"> · ones you've done first</span>
          </div>
          {shown.map((e) => row(fromCatalog(e), e.id))}
          {!isLoading && shown.length === 0 && (
            <p className="text-[11px] text-[var(--text-dim)]">
              Nothing matches{equipment ? ` with ${equipment}` : ""}
              {typed.length >= 2 ? ` “${typed}”` : ""}.
            </p>
          )}
        </div>

        {others.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium uppercase text-[var(--text-dim)]">
              Other exercises
            </div>
            {others.map((e) => row(fromCatalog(e), `o-${e.id}`))}
          </div>
        )}

        {typed.length >= 2 && !exactShown && (
          <button
            onClick={() => {
              onPick({ name: typed, catalog_id: null });
              onClose();
            }}
            className="w-full rounded-xl border border-dashed border-[var(--border)] px-3.5 py-3 text-left text-sm text-[var(--text-dim)]"
          >
            Use “{typed}” as typed
          </button>
        )}
      </div>
    </Sheet>
  );
}
