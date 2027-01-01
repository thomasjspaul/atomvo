import { useState } from "react";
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
import { Card, EmptyState } from "../ui";
import { kgToLb } from "../../lib/format";
import { useInsights, useStats, type InsightRange } from "../../lib/queries";
import { loadWatch, saveWatch, type WatchKey } from "../../lib/segments";
import { BodyComposition } from "./BodyComposition";
import { BodyFatMuscle } from "./BodyFatMuscle";
import { BodyMap } from "./BodyMap";
import { INSIGHT_RANGES, Legend, Segmented, tooltipStyle } from "./chartBits";
import { LeanBalanceRolling } from "./LeanBalanceRolling";
import { LeanFatSplit } from "./LeanFatSplit";
import { ScaleReadings } from "./ScaleReadings";
import { WaistCard } from "./WaistCard";
import { WatchingCard } from "./WatchingCard";

const STATS_DAYS = { "30": 30, "90": 90, "180": 180, "365": 365, all: 730 } as const;
const shortDate = (s: string) => s.slice(5);

/** Progress > Body: body map, per-part trends, weight and composition. One range drives them all. */
export function BodyTab({ imperial, heightCm }: { imperial: boolean; heightCm: number | null }) {
  const [range, setRange] = useState<InsightRange>("180");
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const [watch, setWatchState] = useState<WatchKey[]>(loadWatch);
  const setWatch = (v: WatchKey[]) => {
    setWatchState(v);
    saveWatch(v);
  };
  const stats = useStats(STATS_DAYS[range]);
  const insights = useInsights(range);
  const d = stats.data;
  const ins = insights.data;
  const latestSegments = ins?.body.filter((b) => b.segments).at(-1) ?? null;
  const error = (stats.error ?? insights.error) as Error | null;

  const bfByDate = new Map((ins?.body ?? []).map((b) => [b.date, b.body_fat_pct]));
  const weightData = (d?.weight_trend ?? []).map((p) => ({
    date: shortDate(p.date),
    raw: p.weight_kg == null ? null : imperial ? +kgToLb(p.weight_kg).toFixed(1) : +p.weight_kg.toFixed(1),
    trend: imperial ? +kgToLb(p.trend_kg).toFixed(1) : +p.trend_kg.toFixed(1),
    bf: bfByDate.get(p.date) ?? null,
  }));
  const hasBf = weightData.some((p) => p.bf != null);
  const rate =
    d?.weight_rate_kg_per_week == null
      ? null
      : imperial
        ? kgToLb(d.weight_rate_kg_per_week)
        : d.weight_rate_kg_per_week;

  const toUnit = (kg: number) => +(imperial ? kgToLb(kg) : kg).toFixed(1);
  const muscleData = (d?.muscle_trend ?? []).map((p) => ({
    date: shortDate(p.date),
    raw: p.weight_kg == null ? null : toUnit(p.weight_kg),
    trend: toUnit(p.trend_kg),
  }));
  const muscleReadings = muscleData.filter((p) => p.raw != null).length;
  const muscleRate =
    d?.muscle_rate_kg_per_week == null
      ? null
      : imperial
        ? kgToLb(d.muscle_rate_kg_per_week)
        : d.muscle_rate_kg_per_week;

  return (
    <>
      <Segmented
        options={INSIGHT_RANGES}
        value={range}
        onChange={(r) => {
          setRange(r);
          setPeriod(null);
        }}
      />
      {error && <p className="mb-3 text-xs text-[var(--warn)]">Couldn’t load: {error.message}</p>}
      {!error && (!d || !ins) && <EmptyState>Loading…</EmptyState>}
      <div className="space-y-4">
        {ins && latestSegments && (
          <>
            <WatchingCard body={ins.body} imperial={imperial} watch={watch} />
            <BodyMap
              body={ins.body}
              latest={latestSegments}
              imperial={imperial}
              watch={watch}
              onWatch={setWatch}
            />
          </>
        )}

        <WaistCard range={range} imperial={imperial} heightCm={heightCm} />

        {d && (
      <Card>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-medium">Weight trend</h2>
          {rate != null && (
            <span className="text-xs text-[var(--text-dim)]">
              {rate >= 0 ? "+" : ""}
              {rate.toFixed(2)} {imperial ? "lb" : "kg"}/wk
            </span>
          )}
        </div>
        {weightData.length < 2 ? (
          <p className="text-xs text-[var(--text-dim)]">Log a few weigh-ins to see a trend.</p>
        ) : (
          <ResponsiveContainer width="100%" height={170}>
            <ComposedChart data={weightData}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-dim)" }} interval="preserveStartEnd" />
              <YAxis
                yAxisId="w"
                tick={{ fontSize: 10, fill: "var(--text-dim)" }}
                width={38}
                domain={["dataMin - 1", "dataMax + 1"]}
              />
              {hasBf && (
                <YAxis
                  yAxisId="bf"
                  orientation="right"
                  tick={{ fontSize: 10, fill: "var(--text-dim)" }}
                  width={28}
                  domain={["dataMin - 1", "dataMax + 1"]}
                />
              )}
              <Tooltip contentStyle={tooltipStyle} />
              <Scatter yAxisId="w" dataKey="raw" fill="var(--text-dim)" />
              <Line yAxisId="w" dataKey="trend" stroke="var(--pro)" dot={false} strokeWidth={2} />
              {hasBf && (
                <Line
                  yAxisId="bf"
                  dataKey="bf"
                  stroke="var(--warn)"
                  dot={false}
                  strokeWidth={1.5}
                  connectNulls
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
        {hasBf && (
          <div className="mt-1 flex gap-4 text-[11px] text-[var(--text-dim)]">
            <span>
              <span style={{ color: "var(--pro)" }}>▬</span> weight trend
            </span>
            <span>
              <span style={{ color: "var(--warn)" }}>▬</span> body fat %
            </span>
          </div>
        )}
      </Card>
        )}

      {d && (d.muscle_trend.length > 0 || ins?.body_latest) && (
        <Card>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-medium">Muscle mass trend</h2>
            {muscleRate != null && muscleReadings >= 2 && (
              <span className="text-xs text-[var(--text-dim)]">
                {muscleRate >= 0 ? "+" : ""}
                {muscleRate.toFixed(2)} {imperial ? "lb" : "kg"}/wk
              </span>
            )}
          </div>
          {muscleReadings < 2 ? (
            <p className="text-xs text-[var(--text-dim)]">
              Needs a few scale readings with muscle mass in this range to show a trend.
            </p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={170}>
                <ComposedChart data={muscleData}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-dim)" }} interval="preserveStartEnd" />
                  <YAxis
                    tick={{ fontSize: 10, fill: "var(--text-dim)" }}
                    width={38}
                    domain={["dataMin - 1", "dataMax + 1"]}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Scatter name="reading" dataKey="raw" fill="var(--text-dim)" />
                  <Line name="trend" dataKey="trend" stroke="var(--pro)" dot={false} strokeWidth={2} />
                </ComposedChart>
              </ResponsiveContainer>
              <Legend
                items={[
                  ["var(--text-dim)", "scale reading"],
                  ["var(--pro)", `trend (${imperial ? "lb" : "kg"})`],
                ]}
              />
            </>
          )}
        </Card>
      )}

        {ins?.body_latest && (
          <>
            <LeanFatSplit body={ins.body} imperial={imperial} period={period} />
            <BodyComposition key={range} body={ins.body} imperial={imperial} onSelect={setPeriod} />
            <LeanBalanceRolling body={ins.body} />
            <BodyFatMuscle body={ins.body} imperial={imperial} />
            <ScaleReadings latest={ins.body_latest} imperial={imperial} />
          </>
        )}
      </div>
    </>
  );
}
