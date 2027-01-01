import { useState } from "react";
import { useSearchParams } from "react-router";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useInsights, useSettings, useStats, type InsightRange } from "../lib/queries";
import { Card, EmptyState } from "../components/ui";
import { WhenVisible } from "../components/WhenVisible";
import { Screen } from "../App";
import { BodyTab } from "../components/insights/BodyTab";
import { INSIGHT_RANGES, Legend, Segmented, tooltipStyle } from "../components/insights/chartBits";
import { LaggedScatter } from "../components/insights/LaggedScatter";
import { CarbsVsStrain } from "../components/insights/CarbsVsStrain";
import { GymProgressCard } from "../components/workout/GymProgressCard";
import { MuscleProgressCard } from "../components/workout/MuscleProgressCard";
import { ShareCard } from "../components/workout/ShareCard";
import { MuscleBalanceCard } from "../components/workout/MuscleBalanceCard";
import { CardioProgressCard } from "../components/workout/CardioCard";
import { StrengthVsWeightCard } from "../components/workout/StrengthVsWeightCard";
import { ExerciseNamesCard } from "../components/workout/ExerciseNamesCard";
import { WHOOP_METRICS, hydrationRecoveryInsight, pairDays } from "../lib/insights";

type Range = 14 | 30 | 90;

type Tab = "food" | "body" | "gym";
const TABS: { key: Tab; label: string }[] = [
  { key: "food", label: "Food" },
  { key: "body", label: "Body" },
  { key: "gym", label: "Gym" },
];

export function Progress() {
  // In the URL, so a refresh or a link stays on the same tab.
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.key === params.get("tab"))?.key ?? "food";
  const [range, setRange] = useState<Range>(30);
  const [wRange, setWRange] = useState<InsightRange>("90");
  const stats = useStats(range, tab === "food");
  const insights = useInsights(wRange, tab === "food");
  const settings = useSettings();
  const imperial = (settings.data?.settings.units ?? "imperial") === "imperial";

  const d = stats.data;
  const ins = insights.data;
  const shortDate = (s: string) => s.slice(5);

  const laggedPairs = ins ? pairDays(ins.nutrition, ins.whoop_days, 1) : [];
  const waterInsight = hydrationRecoveryInsight(laggedPairs);

  // Ascending by date — oldest left, most recent right.
  const tdeeData = (d?.target_history ?? []).map((t) => ({
    date: shortDate(t.date),
    target: t.calorie_target,
    tdee: t.tdee_estimate,
    basis: t.basis,
  }));

  return (
    <Screen title="Progress">
      <Segmented
        options={TABS}
        value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })}
      />

      {tab === "body" && (
        <BodyTab imperial={imperial} heightCm={settings.data?.settings.height_cm ?? null} />
      )}

      {tab === "gym" && (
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
          <WhenVisible minHeight={600}>
            <GymProgressCard imperial={imperial} />
          </WhenVisible>
          <WhenVisible minHeight={110}>
            <ExerciseNamesCard imperial={imperial} />
          </WhenVisible>
          <WhenVisible>
            <ShareCard />
          </WhenVisible>
        </div>
      )}

      {tab === "food" && (
        <>
          <Segmented
            options={([14, 30, 90] as Range[]).map((r) => ({ key: r, label: `${r}d` }))}
            value={range}
            onChange={setRange}
          />

          {!d && <EmptyState>Loading…</EmptyState>}

          {d && (
            <div className="space-y-4">
          <Card>
            <h2 className="mb-2 text-sm font-medium">Calories vs target</h2>
            <ResponsiveContainer width="100%" height={170}>
              <ComposedChart data={d.daily.map((x) => ({ ...x, date: shortDate(x.date) }))}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-dim)" }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: "var(--text-dim)" }} width={34} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="calories" fill="var(--cal)" radius={[3, 3, 0, 0]} maxBarSize={18} />
                <Line
                  type="stepAfter"
                  dataKey="calorie_target"
                  stroke="var(--text)"
                  dot={false}
                  strokeWidth={2}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
            <Legend items={[["var(--cal)", "eaten"], ["var(--text)", "target"]]} />
          </Card>

          <Card>
            <h2 className="mb-2 text-sm font-medium">Protein vs target</h2>
            <ResponsiveContainer width="100%" height={170}>
              <ComposedChart data={d.daily.map((x) => ({ ...x, date: shortDate(x.date) }))}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-dim)" }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: "var(--text-dim)" }} width={34} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="protein_g" fill="var(--pro)" radius={[3, 3, 0, 0]} maxBarSize={18} />
                <Line
                  type="stepAfter"
                  dataKey="protein_target_g"
                  stroke="var(--text)"
                  dot={false}
                  strokeWidth={2}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
            <Legend items={[["var(--pro)", "eaten"], ["var(--text)", "target"]]} />
          </Card>

          <Card>
            <h2 className="mb-2 text-sm font-medium">Target &amp; BMR over time</h2>
            {tdeeData.length < 2 ? (
              <p className="text-xs text-[var(--text-dim)]">
                Shows how your target and BMR shift as your weight / synced BMR change.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={160}>
                <ComposedChart data={tdeeData}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-dim)" }} />
                  <YAxis
                    tick={{ fontSize: 10, fill: "var(--text-dim)" }}
                    width={38}
                    domain={["dataMin - 100", "dataMax + 100"]}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="stepAfter" dataKey="tdee" stroke="var(--cal)" dot={false} strokeWidth={2} />
                  <Line
                    type="stepAfter"
                    dataKey="target"
                    stroke="var(--pro)"
                    dot={false}
                    strokeWidth={2}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
            <div className="mt-1 flex gap-4 text-[11px] text-[var(--text-dim)]">
              <span>
                <span className="text-[var(--cal)]">—</span> BMR
              </span>
              <span>
                <span className="text-[var(--pro)]">—</span> calorie target
              </span>
            </div>
          </Card>

          {(d.water_target_ml > 0 || d.daily.some((x) => x.water_ml > 0)) && (
            <Card>
              <h2 className="mb-2 text-sm font-medium">Water</h2>
              <ResponsiveContainer width="100%" height={160}>
                <ComposedChart
                  data={d.daily.map((x) => ({
                    ...x,
                    date: shortDate(x.date),
                    water_target_ml: d.water_target_ml || null,
                  }))}
                >
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-dim)" }} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 10, fill: "var(--text-dim)" }} width={42} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="water_ml" fill="var(--cal)" radius={[3, 3, 0, 0]} maxBarSize={18} />
                  {d.water_target_ml > 0 && (
                    <Line
                      dataKey="water_target_ml"
                      stroke="var(--text)"
                      strokeDasharray="4 3"
                      dot={false}
                      strokeWidth={2}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
              <Legend items={[["var(--cal)", "ml drunk"], ["var(--text)", "target"]]} />
              {waterInsight && (
                <p className="mt-1 text-[11px] text-[var(--text-dim)]">{waterInsight}</p>
              )}
            </Card>
          )}

          {d.daily.some((x) => x.bmr_kcal != null) && (
            <Card>
              <h2 className="mb-2 text-sm font-medium">Eaten vs burned</h2>
              <ResponsiveContainer width="100%" height={160}>
                <ComposedChart data={d.daily.map((x) => ({ ...x, date: shortDate(x.date) }))}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-dim)" }} interval="preserveStartEnd" />
                  <YAxis
                    tick={{ fontSize: 10, fill: "var(--text-dim)" }}
                    width={38}
                    domain={["dataMin - 100", "dataMax + 100"]}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="calories" fill="var(--cal)" radius={[3, 3, 0, 0]} maxBarSize={18} />
                  <Line
                    type="stepAfter"
                    dataKey="bmr_kcal"
                    stroke="var(--text-dim)"
                    strokeDasharray="4 3"
                    dot={false}
                    strokeWidth={1.5}
                    connectNulls
                  />
                  <Line
                    dataKey="burned_kcal"
                    stroke="var(--pro)"
                    dot={false}
                    strokeWidth={2}
                    connectNulls
                  />
                </ComposedChart>
              </ResponsiveContainer>
              <Legend
                items={[
                  ["var(--cal)", "eaten"],
                  ["var(--pro)", "burned"],
                  ["var(--text-dim)", "BMR"],
                ]}
              />
              <p className="mt-1 text-[11px] text-[var(--text-dim)]">
                Burned is your synced expenditure; days with nothing synced fall back to BMR.
              </p>
            </Card>
          )}

          <div className="pt-1">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Nutrition &amp; WHOOP</h2>
              <div className="flex gap-1 rounded-lg bg-[var(--surface-2)] p-0.5 text-[11px]">
                {INSIGHT_RANGES.map((r) => (
                  <button
                    key={r.key}
                    onClick={() => setWRange(r.key)}
                    className={`rounded-md px-1.5 py-0.5 ${
                      wRange === r.key
                        ? "bg-[var(--surface)] font-medium"
                        : "text-[var(--text-dim)]"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {!ins ? (
              <EmptyState>Loading…</EmptyState>
            ) : ins.whoop_days.length === 0 ? (
              <EmptyState>
                Import your Whoop data in Settings to see nutrition-vs-recovery charts.
              </EmptyState>
            ) : (
              <div className="space-y-4">
                <LaggedScatter
                  paired={laggedPairs}
                  whoopMetrics={WHOOP_METRICS.filter((m) => m.key === "recovery_pct")}
                />
                <LaggedScatter
                  paired={laggedPairs}
                  whoopMetrics={WHOOP_METRICS.filter((m) => m.key !== "recovery_pct")}
                />
                <CarbsVsStrain
                  nutrition={ins.nutrition}
                  whoop={ins.whoop_days}
                  workouts={ins.workouts}
                />
                <p className="text-[11px] text-[var(--text-dim)]">
                  Charts 1–2 pair each day’s nutrition with the <em>next</em> day’s WHOOP; Carbs
                  vs Strain is same-day. Associations only — not cause and effect.
                </p>
              </div>
            )}
          </div>

          <Card className="flex items-center justify-around text-center">
            <div>
              <div className="text-2xl font-semibold">{d.adherence.pct}%</div>
              <div className="text-xs text-[var(--text-dim)]">
                days in range ({d.adherence.days_in_range}/{d.adherence.days_logged})
              </div>
            </div>
            <div className="h-10 w-px bg-[var(--border)]" />
            <div>
              <div className="text-2xl font-semibold">{d.adherence.current_streak}</div>
              <div className="text-xs text-[var(--text-dim)]">day streak</div>
            </div>
          </Card>
          <ReferenceMuted />
        </div>
      )}
        </>
      )}
    </Screen>
  );
}

function ReferenceMuted() {
  return (
    <p className="pb-2 text-center text-[11px] text-[var(--text-dim)]">
      “In range” = within 10% of the calorie target and ≥90% of the protein target.
    </p>
  );
}
