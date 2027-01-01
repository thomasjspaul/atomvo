import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { kgToLb } from "../../lib/format";
import {
  METRIC_COLOR,
  PART_KEYS,
  PART_LABEL,
  isGood,
  segmentChange,
  segmentSeries,
  smooth,
  type Metric,
  type Part,
  type SegChange,
} from "../../lib/segments";
import type { InsightsBodyDay } from "../../types";
import { tooltipStyle } from "./chartBits";

const day = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

/** "▼ 1.2 lb ✓", or "no clear change" when it's within the scale's scatter. */
export function ChangeText({
  change,
  metric,
  imperial,
}: {
  change: SegChange | null;
  metric: Metric;
  imperial: boolean;
}) {
  if (!change) return <>not enough readings yet</>;
  if (!change.clear) return <>no clear change in {Math.round(change.days)} days</>;
  const v = Math.abs(imperial ? kgToLb(change.kg) : change.kg).toFixed(1);
  const good = isGood(metric, change.kg);
  return (
    <>
      {change.kg < 0 ? "▼" : "▲"} {v} {imperial ? "lb" : "kg"} in {Math.round(change.days)} days{" "}
      <span
        style={{ color: good ? "var(--good)" : "var(--warn)" }}
        aria-label={good ? "right direction" : "wrong direction"}
      >
        {good ? "✓" : "!"}
      </span>
    </>
  );
}

/** One body part's fat or muscle over time: readings as dots, smoothed trend as the line. */
export function SegmentTrend({
  body,
  part,
  metric,
  imperial,
  action,
}: {
  body: InsightsBodyDay[];
  part: Part;
  metric: Metric;
  imperial: boolean;
  action?: React.ReactNode;
}) {
  const u = imperial ? "lb" : "kg";
  const conv = (kg: number) => +(imperial ? kgToLb(kg) : kg).toFixed(1);
  const pts = segmentSeries(body, PART_KEYS[part], metric);
  const line = smooth(pts);
  const rows = pts.map((p, i) => ({ t: p.t, reading: conv(p.kg), trend: conv(line[i]) }));
  const last = rows[rows.length - 1];

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">
          {PART_LABEL[part]} {metric}
          {part !== "torso" && (
            <span className="font-normal text-[var(--text-dim)]"> · both</span>
          )}
        </h3>
        {action}
      </div>
      {last && (
        <p className="mb-1 text-xs text-[var(--text-dim)]">
          <span className="text-base font-semibold text-[var(--text)]">
            {last.reading} {u}
          </span>{" "}
          · <ChangeText change={segmentChange(pts)} metric={metric} imperial={imperial} />
        </p>
      )}
      {rows.length < 2 ? (
        <p className="py-3 text-xs text-[var(--text-dim)]">
          Needs at least two readings in this range.
        </p>
      ) : (
        <ResponsiveContainer width="100%" height={130}>
          <ComposedChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={day}
              tickCount={4}
              minTickGap={28}
              tick={{ fontSize: 10, fill: "var(--text-dim)" }}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "var(--text-dim)" }}
              width={34}
              tickCount={4}
              allowDecimals={false}
              domain={[(min: number) => Math.floor(min - 0.5), (max: number) => Math.ceil(max + 0.5)]}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(t) => day(Number(t))}
              formatter={(v, name) => [`${v} ${u}`, name]}
            />
            <Scatter name="reading" dataKey="reading" fill="var(--text-dim)" fillOpacity={0.6} />
            <Line
              name="trend"
              dataKey="trend"
              type="monotone"
              stroke={METRIC_COLOR[metric]}
              strokeWidth={2}
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
