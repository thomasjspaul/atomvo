// Finds logged exercise names that look like the same exercise. Rule-based, so it's
// instant and gives the same answer every time; the user decides on each pair.

import type { DuplicatePair } from "./types";

export interface DupeCandidate {
  norm_name: string;
  equipment: string | null; // from the catalog; used when the name doesn't say
  top_weight_kg?: number | null;
}

/** Different wordings of one movement, on normalized names. Order matters. */
const PHRASES: [RegExp, string][] = [
  [/\bdeadhangs?\b/g, "dead hang"],
  [/\brdls?\b/g, "romanian deadlift"],
  [/\bdb\b/g, "dumbbell"],
  [/\bbb\b/g, "barbell"],
  [/\bkb\b/g, "kettlebell"],
  [/\bohp\b/g, "overhead press"],
  [/\bflyes?\b/g, "fly"],
  [/\bflies\b/g, "fly"],
  [/\breverse pec deck\b/g, "rear delt fly machine"],
  [/\brear delt raises?\b/g, "rear delt fly"],
  [/\b(?:lying )?(dumbbell |barbell |ez bar |cable )?skull ?crushers?\b/g, "lying $1triceps extension"],
  [/\b(crossover|cross over)\b/g, "fly"],
  [/\b(pushdown|pressdown|push down)s?\b/g, "pushdown"],
  [/\bsingle arm\b/g, "one arm"],
  [/\bsingle leg\b/g, "one leg"],
];

const EQUIPMENT_WORDS: Record<string, string> = {
  barbell: "barbell",
  dumbbell: "dumbbell",
  kettlebell: "kettlebell",
  cable: "cable",
  rope: "cable",
  machine: "machine",
  smith: "smith",
  band: "band",
  theraband: "band",
  ghd: "ghd",
  bodyweight: "bodyweight",
};

const POSITIONS = new Set(["seated", "standing"]);

function singular(w: string): string {
  if (w === "biceps" || w === "triceps" || w === "press") return w;
  if (w === "bicep" || w === "tricep") return `${w}s`;
  if (/(ch|sh|x)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

interface Parsed {
  norm: string;
  move: string; // movement words, sorted: the part two duplicates must share
  position: string;
  named: string; // equipment said in the name ("" = none)
  equipment: string; // named, else the catalog's
  top: number | null;
}

export function parseExercise(c: DupeCandidate): Parsed {
  let s = c.norm_name;
  for (const [re, to] of PHRASES) s = s.replace(re, to);
  let words = s.split(/\s+/).filter(Boolean).map(singular);

  const equip = new Set<string>();
  words = words.filter((w) => {
    const e = EQUIPMENT_WORDS[w];
    if (e) equip.add(e);
    return !e;
  });
  // "smith machine" is a smith, not a machine.
  if (equip.has("smith")) equip.delete("machine");
  const position = words.filter((w) => POSITIONS.has(w)).join(" ");
  words = words.filter((w) => !POSITIONS.has(w));

  // Words that add nothing: every plain curl is a biceps curl, every pushdown is triceps,
  // and a dumbbell rear delt fly is always bent over.
  const has = (w: string) => words.includes(w);
  if (has("curl")) words = words.filter((w) => w !== "biceps");
  if (has("pushdown")) words = words.filter((w) => w !== "triceps");
  if (has("rear") && has("delt") && has("bent")) {
    words = words.filter((w) => w !== "bent" && w !== "over");
    if (!equip.size) equip.add("dumbbell");
  }

  const named = [...equip].sort().join("+");
  return {
    norm: c.norm_name,
    move: [...new Set(words)].sort().join(" "),
    position,
    named,
    equipment: named || c.equipment || "",
    top: c.top_weight_kg ?? null,
  };
}

export const pairKey = (a: string, b: string) => [a, b].sort().join("|");

/**
 * Pairs worth a look, surest first. "same" = only the wording differs. "check" = same
 * movement, but one name leaves out the equipment or position, so only the user knows.
 * Names that each state different equipment (barbell vs dumbbell bench) are never paired.
 */
export function findDuplicates(
  items: DupeCandidate[],
  distinct: ReadonlySet<string> = new Set(),
): DuplicatePair[] {
  const parsed = items.filter((i) => i.norm_name).map(parseExercise);
  const out: DuplicatePair[] = [];
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      const a = parsed[i];
      const b = parsed[j];
      if (!a.move || a.move !== b.move || distinct.has(pairKey(a.norm, b.norm))) continue;
      if (a.position && b.position && a.position !== b.position) continue;
      if (a.named && b.named && a.named !== b.named) continue;

      // Neither name says it, or the catalog doesn't know: nothing tells them apart.
      const sameEquipment =
        a.equipment === b.equipment || a.named === b.named || !a.equipment || !b.equipment;
      // 110 lb against 17 lb is a machine against dumbbells, whatever the catalog says.
      const weightsApart = a.top && b.top && Math.max(a.top, b.top) / Math.min(a.top, b.top) > 3;
      if (sameEquipment && weightsApart) {
        out.push({ a: a.norm, b: b.norm, confidence: "check", reason: "Same movement, but very different weights: maybe different equipment" });
      } else if (sameEquipment && a.position === b.position) {
        out.push({ a: a.norm, b: b.norm, confidence: "same", reason: "Same movement and equipment, worded differently" });
      } else if (!sameEquipment) {
        out.push({ a: a.norm, b: b.norm, confidence: "check", reason: "Same movement, but only one name says the equipment" });
      } else {
        out.push({ a: a.norm, b: b.norm, confidence: "check", reason: "Same movement, but only one name says seated or standing" });
      }
    }
  }
  return out.sort((x, y) => (x.confidence === y.confidence ? 0 : x.confidence === "same" ? -1 : 1));
}
