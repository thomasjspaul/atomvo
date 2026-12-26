import type { ExercisePerformedSet } from "../types";
import { kgToLb, lbToKg } from "./format";

/**
 * "Today's aim" for one exercise, from double progression:
 * stay at a weight and add reps until every set at it reaches the top of the
 * rep range at RPE 9 or easier, then add the smallest weight step and start
 * again at the bottom of the range. Pure, so it runs instantly on the client.
 */
export type AimKind = "first" | "add_weight" | "beat_reps" | "drop" | "bodyweight";

export interface TodaysAim {
  kind: AimKind;
  /** Short headline, e.g. "Add weight: 50 lb × 8+". */
  headline: string;
  /** One line of why, e.g. "Last time: all sets hit 12 at RPE 8." */
  detail: string;
  /** Weight (kg) and reps that count as hitting the aim; null = no weight target. */
  weight_kg: number | null;
  reps: number | null;
}

/** "8-12" / "8–12" → [8, 12]; "10" → [10, 10]; anything else → null. */
export function parseRepRange(s: string | null | undefined): [number, number] | null {
  if (!s) return null;
  const m = s.match(/(\d+)\s*(?:[-–—to]+\s*(\d+))?/);
  if (!m) return null;
  const lo = Number(m[1]);
  const hi = m[2] ? Number(m[2]) : lo;
  return lo > 0 && hi >= lo ? [lo, hi] : null;
}

/** The smallest sensible jump from a weight, in the user's units: ~2.5% rounded to a plate/pin. */
export function weightStep(kg: number, imperial: boolean): number {
  if (imperial) {
    const lb = kgToLb(kg);
    return lbToKg(lb < 200 ? 5 : 10);
  }
  return kg < 100 ? 2.5 : 5;
}

/** Round a kg value to the nearest whole step in the user's units (whole lb / 0.5 kg). */
function roundToUnit(kg: number, imperial: boolean): number {
  if (imperial) return lbToKg(Math.round(kgToLb(kg) / 5) * 5);
  return Math.round(kg * 2) / 2;
}

const fmt = (kg: number, imperial: boolean) =>
  imperial ? `${Math.round(kgToLb(kg) * 2) / 2} lb` : `${Math.round(kg * 4) / 4} kg`;

const sameWeight = (a: number, b: number) => Math.abs(a - b) < 0.05;

export function todaysAim(
  last: { sets: ExercisePerformedSet[] } | null,
  targetReps: string | null,
  imperial: boolean,
): TodaysAim {
  const range = parseRepRange(targetReps);
  const rangeText = range ? (range[0] === range[1] ? `${range[0]}` : `${range[0]}–${range[1]}`) : null;
  const working = (last?.sets ?? []).filter((s) => !s.is_warmup && s.reps != null && s.reps > 0);

  if (!working.length) {
    return {
      kind: "first",
      headline: rangeText
        ? `First time: pick a weight you can do for ${rangeText} reps`
        : "First time: find a weight that leaves 1–2 reps in the tank",
      detail: "Aim for RPE 8–9 on your working sets. Today's sets become the number to beat.",
      weight_kg: null,
      reps: range ? range[0] : null,
    };
  }

  // Bodyweight (no load logged): progress by reps.
  if (working.every((s) => s.weight_kg == null)) {
    const best = Math.max(...working.map((s) => s.reps!));
    const atTop = range != null && working.every((s) => s.reps! >= range[1]);
    return {
      kind: "bodyweight",
      headline: atTop ? "Add load or slow the reps down" : `Beat ${best} reps`,
      detail: atTop
        ? `Last time every set hit ${range![1]}+. Hold a weight, or use a harder variation.`
        : `Last time your best set was ${best}. One more rep on any set is progress.`,
      weight_kg: null,
      reps: atTop ? null : best + 1,
    };
  }

  // Reference = the sets at last time's heaviest weight (the ramp-up sets don't count).
  const top = Math.max(...working.map((s) => s.weight_kg ?? 0));
  const ref = working.filter((s) => s.weight_kg != null && sameWeight(s.weight_kg, top));
  const reps = ref.map((s) => s.reps!);
  const rpes = ref.map((s) => s.rpe).filter((r): r is number => r != null);
  const maxRpe = rpes.length ? Math.max(...rpes) : null;
  const best = Math.max(...reps);
  const repList = reps.join(", ");
  const rpeText = maxRpe != null ? ` at RPE ${maxRpe <= 5 ? "<6" : maxRpe}` : "";
  const w = fmt(top, imperial);

  if (range) {
    const [lo, hi] = range;

    // Every set at the top weight reached the top of the range, not at failure → add weight.
    if (reps.every((r) => r >= hi) && (maxRpe == null || maxRpe <= 9)) {
      const next = top + weightStep(top, imperial);
      return {
        kind: "add_weight",
        headline: `Add weight: ${fmt(next, imperial)} × ${lo}+`,
        detail:
          `Last time: ${w} × ${repList}${rpeText}, top of ${rangeText}.` +
          (maxRpe == null ? " (If those felt like RPE 9 or easier.)" : ""),
        weight_kg: next,
        reps: lo,
      };
    }

    // Well short of the range, or at failure below it → the weight is too heavy for now.
    if (best < lo - 1 || (best < lo && maxRpe != null && maxRpe >= 10)) {
      const lighter = roundToUnit(top * 0.92, imperial);
      return {
        kind: "drop",
        headline: `Drop to about ${fmt(lighter, imperial)}, aim for ${rangeText}`,
        detail: `Last time: ${w} × ${repList}${rpeText}, below the ${rangeText} range. Build back up from there.`,
        weight_kg: lighter,
        reps: lo,
      };
    }
  }

  const goal = best + 1;
  return {
    kind: "beat_reps",
    headline: `Stay at ${w}: beat ${repList}`,
    detail:
      `Last time: ${w} × ${repList}${rpeText}. One more rep on any set is progress` +
      (range ? `; add weight once every set hits ${range[1]}.` : "."),
    weight_kg: top,
    reps: goal,
  };
}

/** Whether today's logged working sets already meet the aim. */
export function aimMet(aim: TodaysAim, today: ExercisePerformedSet[]): boolean {
  if (aim.reps == null) return false;
  return today.some(
    (s) =>
      !s.is_warmup &&
      s.reps != null &&
      s.reps >= aim.reps! &&
      (aim.weight_kg == null || (s.weight_kg != null && s.weight_kg >= aim.weight_kg - 0.05)),
  );
}
