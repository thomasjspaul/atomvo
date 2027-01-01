import type { InsightRange } from "../../lib/queries";

export const tooltipStyle = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  fontSize: 12,
};

export function Legend({ items }: { items: Array<[string, string]> }) {
  return (
    <div className="mt-1 flex gap-4 text-[11px] text-[var(--text-dim)]">
      {items.map(([color, label]) => (
        <span key={label}>
          <span style={{ color }}>▬</span> {label}
        </span>
      ))}
    </div>
  );
}

export const INSIGHT_RANGES: { key: InsightRange; label: string }[] = [
  { key: "30", label: "30d" },
  { key: "90", label: "90d" },
  { key: "180", label: "6mo" },
  { key: "365", label: "1y" },
  { key: "all", label: "All" },
];

/** Full-width segmented control (tabs, date ranges). */
export function Segmented<K extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
}) {
  return (
    <div className="mb-4 flex gap-1 rounded-xl bg-[var(--surface-2)] p-1 text-sm">
      {options.map((o) => (
        <button
          key={o.key}
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
          className={`flex-1 rounded-lg py-1.5 ${
            value === o.key ? "bg-[var(--surface)] font-medium" : "text-[var(--text-dim)]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
