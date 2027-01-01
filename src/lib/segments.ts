// Fat and muscle per body part, from scales with hand electrodes. Pure, no React.
import type { BodySegmentKey, InsightsBodyDay } from "../types";
import { MIN_READINGS, MIN_SPAN_DAYS } from "./bodycomp";
import { linfit } from "./insights";

export type Part = "torso" | "arms" | "legs";
export type Metric = "fat" | "muscle";
export type WatchKey = `${Part}:${Metric}`;

export const PART_KEYS: Record<Part, BodySegmentKey[]> = {
  torso: ["trunk"],
  arms: ["left_arm", "right_arm"],
  legs: ["left_leg", "right_leg"],
};
export const PART_LABEL: Record<Part, string> = { torso: "Torso", arms: "Arm", legs: "Leg" };
/** Same colours as fat and lean mass in the other body cards. */
export const METRIC_COLOR: Record<Metric, string> = { fat: "var(--warn)", muscle: "var(--pro)" };

export interface SegPoint {
  iso: string;
  t: number; // ms, for a true time axis
  kg: number;
}

/** Sum of the given parts for every day that has all of them. */
export function segmentSeries(
  body: InsightsBodyDay[],
  keys: BodySegmentKey[],
  metric: Metric,
): SegPoint[] {
  const out: SegPoint[] = [];
  for (const b of body) {
    const vals = keys.map((k) => b.segments?.[k]?.[metric === "fat" ? "fat_kg" : "muscle_kg"]);
    if (vals.some((v) => v == null)) continue;
    out.push({
      iso: b.date,
      t: Date.parse(`${b.date}T00:00:00Z`),
      kg: vals.reduce<number>((a, v) => a + v!, 0),
    });
  }
  return out;
}

export interface SegChange {
  kg: number; // along the least-squares line, first reading to last
  days: number;
  clear: boolean; // bigger than the scale's own scatter
}

/** Change over the range, or null with too few readings. */
export function segmentChange(pts: SegPoint[]): SegChange | null {
  if (pts.length < MIN_READINGS) return null;
  const xy = pts.map((p) => ({ x: p.t / 86_400_000, y: p.kg }));
  const days = xy[xy.length - 1].x - xy[0].x;
  const fit = linfit(xy);
  if (!fit || days < MIN_SPAN_DAYS) return null;
  const mean = xy.reduce((a, p) => a + p.x, 0) / xy.length;
  const sxx = xy.reduce((a, p) => a + (p.x - mean) ** 2, 0);
  const sse = xy.reduce((a, p) => a + (p.y - fit.intercept - fit.slope * p.x) ** 2, 0);
  const se = Math.sqrt(sse / Math.max(1, xy.length - 2) / sxx) * days;
  const kg = fit.slope * days;
  // The scale reports 0.1 kg steps, so anything smaller isn't a change.
  return { kg, days, clear: Math.abs(kg) >= Math.max(0.1, 2 * se) };
}

/** Smoothed line: each reading pulls it by an amount that grows with the gap since the last. */
export function smooth(pts: SegPoint[], halfLifeDays = 7): number[] {
  let cur = 0;
  return pts.map((p, i) => {
    if (i === 0) return (cur = p.kg);
    const gap = (p.t - pts[i - 1].t) / 86_400_000;
    return (cur += (1 - 0.5 ** (gap / halfLifeDays)) * (p.kg - cur));
  });
}

/** Less fat or more muscle. */
export const isGood = (metric: Metric, kg: number) => (metric === "fat" ? kg < 0 : kg > 0);

// Which trends are pinned to the top of the Body tab; remembered on this device.
const KEY = "atomvo.body_watch";
const DEFAULT_WATCH: WatchKey[] = ["torso:fat", "legs:muscle"];
const ALL: WatchKey[] = ["torso:fat", "torso:muscle", "legs:fat", "legs:muscle", "arms:fat", "arms:muscle"];

export function loadWatch(): WatchKey[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
    return Array.isArray(v) ? ALL.filter((k) => v.includes(k)) : DEFAULT_WATCH;
  } catch {
    return DEFAULT_WATCH;
  }
}
export function saveWatch(v: WatchKey[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* private mode: lasts until the page closes */
  }
}
