import { useState } from "react";
import { Button, Field, Sheet, Spinner, TextInput } from "../ui";
import { ExercisePickerField } from "./ExercisePickerField";
import { SlotCriteriaEditor } from "./SlotCriteriaEditor";
import {
  MUSCLE_TARGETS,
  defaultSlotLabel,
  isKeyTarget,
  type SlotCriteria,
} from "../../../shared/muscles";
import { useReplaceTemplateItems, useUpsertTemplate } from "../../lib/queries";
import { groupTemplateItems } from "../../lib/workout";
import type { WorkoutTemplate } from "../../types";

type Pick = { key: string; name: string; catalog_id: string | null };
type Slot = Pick & {
  /** null = a specific exercise; set = a muscle slot (name is its label). */
  crit: SlotCriteria | null;
  group_key: string | null;
  target_sets: string;
  target_reps: string;
  target_rpe: string;
  alts: Pick[];
};
type Mode = "exercise" | "muscle";

const AREAS = [...new Set(MUSCLE_TARGETS.map((t) => t.area))];
const hasCrit = (c: SlotCriteria) => c.targets.length > 0 || c.movements.length > 0;
const rid = () => Math.random().toString(36).slice(2);
const blankPick = (): Pick => ({ key: rid(), name: "", catalog_id: null });
const blankSlot = (crit: SlotCriteria | null = null): Slot => ({
  ...blankPick(),
  crit,
  group_key: null,
  target_sets: "",
  target_reps: "",
  target_rpe: "",
  alts: [],
});

const smallInput =
  "rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-1.5 text-center text-sm outline-none";

export function TemplateEditor({
  template,
  onClose,
}: {
  template: WorkoutTemplate | null;
  onClose: () => void;
}) {
  const upsert = useUpsertTemplate();
  const replaceItems = useReplaceTemplateItems();
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [slots, setSlots] = useState<Slot[]>(
    template
      ? groupTemplateItems(template.items).map(({ primary, alternatives }) => ({
          key: primary.id,
          name: primary.name,
          catalog_id: primary.catalog_id,
          crit: primary.slot,
          group_key: primary.group_key,
          target_sets: primary.target_sets == null ? "" : String(primary.target_sets),
          target_reps: primary.target_reps ?? "",
          target_rpe: primary.target_rpe == null ? "" : String(primary.target_rpe),
          alts: alternatives.map((a) => ({ key: a.id, name: a.name, catalog_id: a.catalog_id })),
        }))
      : [],
  );
  // A baseline with any muscle slot is a muscle-group workout. A new one asks first.
  const [mode, setMode] = useState<Mode | null>(
    template
      ? template.items.some((it) => it.slot)
        ? "muscle"
        : "exercise"
      : null,
  );
  const [moreOpen, setMoreOpen] = useState<string | null>(null);

  const busy = upsert.isPending || replaceItems.isPending;
  const incompleteSlot = slots.some((s) => s.crit && !hasCrit(s.crit));

  const setSlot = (key: string, patch: Partial<Slot>) =>
    setSlots((ss) => ss.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const setAlt = (slotKey: string, altKey: string, patch: Partial<Pick>) =>
    setSlots((ss) =>
      ss.map((s) =>
        s.key === slotKey
          ? { ...s, alts: s.alts.map((a) => (a.key === altKey ? { ...a, ...patch } : a)) }
          : s,
      ),
    );
  const removeSlot = (key: string) => setSlots((ss) => ss.filter((x) => x.key !== key));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= slots.length) return;
    setSlots((ss) => {
      const next = ss.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };

  // Muscle grid: tap to add a slot for that muscle, tap again to take it out.
  const muscleOn = (id: string) => slots.some((s) => s.crit?.targets.includes(id));
  const toggleMuscle = (id: string) => {
    if (!muscleOn(id)) {
      setSlots((ss) => [
        ...ss,
        blankSlot({ targets: [id], movements: [], ...(isKeyTarget(id) ? {} : { optional: true }) }),
      ]);
      return;
    }
    setSlots((ss) =>
      ss.flatMap((s) => {
        if (!s.crit?.targets.includes(id)) return [s];
        const targets = s.crit.targets.filter((t) => t !== id);
        return targets.length || s.crit.movements.length
          ? [{ ...s, crit: { ...s.crit, targets } }]
          : [];
      }),
    );
  };

  const save = async () => {
    if (!name.trim()) return;
    const saved = await upsert.mutateAsync({
      id: template?.id,
      name: name.trim(),
      description: description.trim() || null,
    });
    await replaceItems.mutateAsync({
      id: saved.id,
      items: slots
        .filter((s) => (s.crit ? hasCrit(s.crit) : s.name.trim()))
        .map((s, position) => ({
          name: s.crit ? s.name.trim() || defaultSlotLabel(s.crit) : s.name.trim(),
          catalog_id: s.crit ? null : s.catalog_id,
          slot: s.crit,
          group_key: s.group_key,
          target_sets: s.target_sets ? Number(s.target_sets) : null,
          target_reps: s.target_reps.trim() || null,
          target_rpe: s.target_rpe ? Number(s.target_rpe) : null,
          position,
          alternatives: s.alts
            .filter((a) => a.name.trim())
            .map((a) => ({ name: a.name.trim(), catalog_id: a.catalog_id })),
        })),
    });
    onClose();
  };

  const title = template ? "Edit baseline" : "New baseline";

  if (!mode) {
    const choice = (m: Mode, heading: string, body: string) => (
      <button
        onClick={() => {
          setMode(m);
          if (m === "exercise") setSlots([blankSlot()]);
        }}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left active:brightness-95"
      >
        <div className="text-sm font-semibold">{heading}</div>
        <div className="mt-0.5 text-[11px] text-[var(--text-dim)]">{body}</div>
      </button>
    );
    return (
      <Sheet open onClose={onClose} title={title}>
        <div className="space-y-2">
          <p className="text-[11px] text-[var(--text-dim)]">What kind of workout?</p>
          {choice(
            "muscle",
            "Muscle groups",
            "Tap the muscles to train. You choose the exercise for each one during the workout, based on the equipment you have and how you feel.",
          )}
          {choice(
            "exercise",
            "Specific exercises",
            "A fixed list of exercises with sets, reps and RPE targets.",
          )}
        </div>
      </Sheet>
    );
  }

  const header = (
    <>
      <Field label="Name">
        <TextInput
          autoFocus={!template}
          placeholder={mode === "muscle" ? "e.g. Upper 1 (horizontal focus)" : "e.g. Upper 1"}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label="Notes (optional)">
        <TextInput
          placeholder="focus, order, cues…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
    </>
  );

  const arrows = (i: number, key: string) => (
    <div className="flex flex-none items-center gap-0.5 text-[var(--text-dim)]">
      <button
        onClick={() => move(i, -1)}
        disabled={i === 0}
        className="px-1 disabled:opacity-30"
        aria-label="Move up"
      >
        ↑
      </button>
      <button
        onClick={() => move(i, 1)}
        disabled={i === slots.length - 1}
        className="px-1 disabled:opacity-30"
        aria-label="Move down"
      >
        ↓
      </button>
      <button onClick={() => removeSlot(key)} className="px-1 text-[var(--warn)]" aria-label="Remove">
        ✕
      </button>
    </div>
  );

  const altRows = (s: Slot) => (
    <>
      {s.alts.map((a) => (
        <div key={a.key} className="mt-1.5 flex items-center gap-1.5 pl-4">
          <span className="text-[11px] text-[var(--text-dim)]">{s.crit ? "try" : "or"}</span>
          <div className="flex-1">
            <ExercisePickerField
              placeholder={s.crit ? "Suggested exercise" : "Alternative"}
              value={{ name: a.name, catalog_id: a.catalog_id }}
              onChange={(v) => setAlt(s.key, a.key, v)}
            />
          </div>
          <button
            onClick={() => setSlot(s.key, { alts: s.alts.filter((x) => x.key !== a.key) })}
            className="px-1 text-[var(--warn)]"
            aria-label="Remove alternative"
          >
            ✕
          </button>
        </div>
      ))}
      <button
        onClick={() => setSlot(s.key, { alts: [...s.alts, blankPick()] })}
        className="mt-1.5 pl-4 text-[11px] text-[var(--text-dim)] underline"
      >
        {s.crit ? "＋ suggested exercise (shown first)" : "＋ alternative"}
      </button>
    </>
  );

  const footer = (
    <div className="flex gap-2">
      <Button className="flex-1" disabled={!name.trim() || busy || incompleteSlot} onClick={save}>
        {busy ? <Spinner /> : "Save"}
      </Button>
      <Button variant="subtle" onClick={onClose}>
        Cancel
      </Button>
    </div>
  );

  if (mode === "exercise") {
    return (
      <Sheet open onClose={onClose} title={title}>
        <div className="space-y-3">
          {header}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--text-dim)]">Exercises</div>
            {slots.map((s, i) => (
              <div key={s.key} className="rounded-lg border border-[var(--border)] p-2">
                <ExercisePickerField
                  value={{ name: s.name, catalog_id: s.catalog_id }}
                  onChange={(v) => setSlot(s.key, v)}
                />
                <div className="mt-1.5 flex items-center gap-1.5">
                  <input
                    inputMode="numeric"
                    placeholder="sets"
                    value={s.target_sets}
                    onChange={(e) =>
                      setSlot(s.key, { target_sets: e.target.value.replace(/\D/g, "") })
                    }
                    className={`w-12 ${smallInput}`}
                  />
                  <span className="text-xs text-[var(--text-dim)]">×</span>
                  <input
                    placeholder="reps"
                    value={s.target_reps}
                    onChange={(e) => setSlot(s.key, { target_reps: e.target.value })}
                    className={`w-16 ${smallInput}`}
                  />
                  <input
                    inputMode="decimal"
                    placeholder="RPE"
                    value={s.target_rpe}
                    onChange={(e) =>
                      setSlot(s.key, { target_rpe: e.target.value.replace(/[^\d.]/g, "") })
                    }
                    className={`w-12 ${smallInput}`}
                  />
                  <div className="ml-auto">{arrows(i, s.key)}</div>
                </div>
                {altRows(s)}
              </div>
            ))}
            <button
              onClick={() => setSlots((ss) => [...ss, blankSlot()])}
              className="w-full rounded-lg border border-dashed border-[var(--border)] py-1.5 text-xs text-[var(--text-dim)]"
            >
              ＋ Add exercise
            </button>
          </div>
          {footer}
        </div>
      </Sheet>
    );
  }

  const keyCount = slots.filter((s) => s.crit && !s.crit.optional).length;
  const optCount = slots.filter((s) => s.crit?.optional).length;

  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="space-y-3">
        {header}

        <div className="space-y-2">
          <div className="text-xs font-medium text-[var(--text-dim)]">Tap muscles to add them</div>
          {AREAS.map((area) => (
            <div key={area}>
              <div className="mb-1 text-[10px] uppercase text-[var(--text-dim)]">{area}</div>
              <div className="flex flex-wrap gap-1">
                {MUSCLE_TARGETS.filter((t) => t.area === area).map((t) => {
                  const on = muscleOn(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleMuscle(t.id)}
                      className={`rounded-full border px-2.5 py-1 text-xs ${
                        on
                          ? "border-[var(--pro)] bg-[var(--pro)] font-medium text-black"
                          : "border-[var(--border)] bg-[var(--surface-2)]"
                      }`}
                    >
                      {on && "✓ "}
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between">
            <div className="text-xs font-medium text-[var(--text-dim)]">Your workout, in order</div>
            {slots.length > 0 && (
              <div className="text-[11px] text-[var(--text-dim)]">
                {keyCount} key · {optCount} optional
              </div>
            )}
          </div>
          <p className="text-[11px] leading-snug text-[var(--text-dim)]">
            <b>Key</b>: the big muscles worked by compound lifts. Do these even on a short day; they
            keep the routine strong. <b>Optional</b>: smaller muscles and accessories, for when you
            have time. Tap Key / Optional to switch.
          </p>
          {slots.length === 0 && (
            <p className="rounded-lg border border-dashed border-[var(--border)] p-3 text-center text-[11px] text-[var(--text-dim)]">
              Nothing yet. Tap muscles above.
            </p>
          )}
          {slots.map((s, i) => (
            <div key={s.key} className="rounded-lg border border-[var(--border)] p-2">
              {s.crit ? (
                <>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSlot(s.key, {
                          crit: s.crit!.optional
                            ? { targets: s.crit!.targets, movements: s.crit!.movements }
                            : { ...s.crit!, optional: true },
                        })
                      }
                      className={`flex-none rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        s.crit.optional
                          ? "border border-dashed border-[var(--border)] text-[var(--text-dim)]"
                          : "bg-[var(--pro)] text-black"
                      }`}
                      aria-label="Toggle key or optional"
                    >
                      {s.crit.optional ? "Optional" : "Key"}
                    </button>
                    <input
                      value={s.name}
                      placeholder={defaultSlotLabel(s.crit)}
                      onChange={(e) => setSlot(s.key, { name: e.target.value })}
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-sm outline-none focus:border-[var(--pro)]"
                    />
                    {arrows(i, s.key)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setMoreOpen((k) => (k === s.key ? null : s.key))}
                    className="mt-1 text-[11px] text-[var(--text-dim)] underline"
                  >
                    {moreOpen === s.key
                      ? "Hide options"
                      : `More: movement, combine muscles, suggestions${
                          s.crit.movements.length || s.alts.length ? " (set)" : ""
                        }`}
                  </button>
                  {moreOpen === s.key && (
                    <div className="mt-1.5 space-y-1.5">
                      <SlotCriteriaEditor
                        value={s.crit}
                        onChange={(crit) => setSlot(s.key, { crit })}
                      />
                      {altRows(s)}
                    </div>
                  )}
                </>
              ) : (
                // An older baseline can mix in a fixed exercise; keep it editable.
                <div className="flex items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <ExercisePickerField
                      value={{ name: s.name, catalog_id: s.catalog_id }}
                      onChange={(v) => setSlot(s.key, v)}
                    />
                  </div>
                  {arrows(i, s.key)}
                </div>
              )}
            </div>
          ))}
        </div>

        {footer}
      </div>
    </Sheet>
  );
}
