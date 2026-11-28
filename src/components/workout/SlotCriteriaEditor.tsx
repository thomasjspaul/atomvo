import { useMemo, useState } from "react";
import {
  MOVEMENTS,
  MUSCLE_TARGETS,
  movementLabel,
  targetLabel,
  type SlotCriteria,
} from "../../../shared/muscles";
import { movementsFor, slotMatches, useTaggedCatalog } from "../../lib/slots";

const AREAS = [...new Set(MUSCLE_TARGETS.map((t) => t.area))];

function Chip({
  on,
  dim,
  onClick,
  children,
}: {
  on: boolean;
  dim?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 text-xs ${
        on
          ? "border-[var(--pro)] bg-[var(--pro)] font-medium text-black"
          : `border-[var(--border)] bg-[var(--surface-2)] ${dim ? "opacity-50" : ""}`
      }`}
    >
      {children}
    </button>
  );
}

const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

/** Pick a muscle slot's sub-groups and movements, with a live count of matching exercises. */
export function SlotCriteriaEditor({
  value,
  onChange,
}: {
  value: SlotCriteria;
  onChange: (v: SlotCriteria) => void;
}) {
  const empty = !value.targets.length && !value.movements.length;
  const [open, setOpen] = useState(empty);
  const [allMoves, setAllMoves] = useState(false);
  const [preview, setPreview] = useState(false);
  const { exercises } = useTaggedCatalog();

  const matches = useMemo(() => slotMatches(exercises, value), [exercises, value]);
  const relevant = useMemo(
    () => (value.targets.length ? movementsFor(exercises, value.targets) : null),
    [exercises, value.targets],
  );
  const moves = MOVEMENTS.filter(
    (m) => allMoves || !relevant || relevant.has(m.id) || value.movements.includes(m.id),
  );

  const summary = (
    <div className="flex flex-wrap items-center gap-1">
      {value.targets.map((id) => (
        <span key={id} className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[11px]">
          {targetLabel(id)}
        </span>
      ))}
      {value.movements.map((id) => (
        <span
          key={id}
          className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] italic"
        >
          {movementLabel(id)}
        </span>
      ))}
      {empty && (
        <span className="text-[11px] text-[var(--warn)]">Pick at least one muscle or movement</span>
      )}
    </div>
  );

  return (
    <div className="space-y-1.5">
      {summary}
      <div className="flex items-center justify-between text-[11px] text-[var(--text-dim)]">
        <button type="button" className="underline" onClick={() => setOpen((o) => !o)}>
          {open ? "Done choosing" : "Change muscles & movements"}
        </button>
        {!empty && (
          <button type="button" className="underline" onClick={() => setPreview((p) => !p)}>
            {matches.length} exercise{matches.length === 1 ? "" : "s"} match
          </button>
        )}
      </div>

      {preview && !empty && (
        <p className="text-[11px] leading-snug text-[var(--text-dim)]">
          {matches
            .slice(0, 12)
            .map((e) => e.name)
            .join(", ")}
          {matches.length > 12 && ` … and ${matches.length - 12} more`}
          {matches.length === 0 && "Nothing matches. Try fewer movements or more muscles."}
        </p>
      )}

      {open && (
        <div className="space-y-2 rounded-lg border border-[var(--border)] p-2">
          <div className="text-[11px] font-medium text-[var(--text-dim)]">Muscles</div>
          {AREAS.map((area) => (
            <div key={area}>
              <div className="mb-1 text-[10px] uppercase text-[var(--text-dim)]">{area}</div>
              <div className="flex flex-wrap gap-1">
                {MUSCLE_TARGETS.filter((t) => t.area === area).map((t) => (
                  <Chip
                    key={t.id}
                    on={value.targets.includes(t.id)}
                    onClick={() => onChange({ ...value, targets: toggle(value.targets, t.id) })}
                  >
                    {t.label}
                  </Chip>
                ))}
              </div>
            </div>
          ))}

          <div className="pt-1 text-[11px] font-medium text-[var(--text-dim)]">
            Movement <span className="font-normal">(optional, narrows the list)</span>
          </div>
          <div className="flex flex-wrap gap-1">
            {moves.map((m) => (
              <Chip
                key={m.id}
                on={value.movements.includes(m.id)}
                onClick={() => onChange({ ...value, movements: toggle(value.movements, m.id) })}
              >
                {m.label}
              </Chip>
            ))}
          </div>
          {relevant && (
            <button
              type="button"
              className="text-[11px] text-[var(--text-dim)] underline"
              onClick={() => setAllMoves((a) => !a)}
            >
              {allMoves ? "Only movements for these muscles" : "Show all movements"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
