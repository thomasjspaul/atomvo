import type { SlotCriteria } from "../../shared/muscles";

/**
 * Ready-made muscle-group baselines: a 4-day upper/lower split that trains
 * every major muscle twice a week from two angles. Picking one only fills the
 * baseline editor; nothing is saved until the user taps Save.
 * Key slots (first) are the short-day minimum; optional ones are accessories.
 */
export interface StarterBaseline {
  name: string;
  description: string;
  slots: (SlotCriteria & { label: string })[];
}

const slot = (
  label: string,
  targets: string[],
  movements: string[],
  optional = false,
): StarterBaseline["slots"][number] => ({
  label,
  targets,
  movements,
  ...(optional ? { optional: true } : {}),
});

export const STARTER_BASELINES: StarterBaseline[] = [
  {
    name: "Upper 1 (horizontal focus)",
    description:
      "Flat press + row lead. Short on time: do the 3 key slots (a push, a pull, a press).",
    slots: [
      slot("Mid chest – flat press", ["mid_chest"], ["horizontal_press"]),
      slot("Upper back – row", ["upper_back"], ["horizontal_pull"]),
      slot("Front delts – overhead press", ["front_delts"], ["vertical_press"]),
      slot("Side delts – lateral raise", ["side_delts"], ["lateral_raise"], true),
      slot("Triceps – pushdown", ["triceps_lateral"], ["triceps_extension"], true),
      slot("Biceps – curl", ["biceps"], ["curl"], true),
    ],
  },
  {
    name: "Upper 2 (vertical & incline focus)",
    description:
      "Incline press + pulldown lead; rear delts are key here as the day's only rowing/posture work.",
    slots: [
      slot("Upper chest – incline press", ["upper_chest"], ["incline_press"]),
      slot("Lats – pulldown / pull-up", ["lats"], ["vertical_pull"]),
      slot("Rear delts – reverse fly / wide row", ["rear_delts"], ["rear_delt", "horizontal_pull"]),
      slot("Side delts – lateral raise", ["side_delts"], ["lateral_raise"], true),
      slot("Triceps long head – overhead extension", ["triceps_long"], ["overhead_extension"], true),
      slot("Brachialis – hammer curl", ["brachialis"], ["hammer_curl"], true),
    ],
  },
  {
    name: "Lower 1 (quad focus)",
    description:
      "Heavy squat first, quads again on one leg. Short on time: do the 3 key slots.",
    slots: [
      slot("Quads & glutes – squat", ["quads", "glutes"], ["squat"]),
      slot("Hamstrings – hip hinge", ["hamstrings"], ["hinge"]),
      slot("Quads & glutes – single leg", ["quads", "glutes"], ["single_leg"]),
      slot("Calves – straight-knee raise", ["calves_straight"], ["calf_raise"], true),
      slot("Abs – crunch / leg raise", ["abs"], ["core_flexion", "hip_flexion"], true),
    ],
  },
  {
    name: "Lower 2 (posterior chain focus)",
    description:
      "Heavy hinge first; hamstrings twice (hip and knee). Short on time: do the 3 key slots.",
    slots: [
      slot("Hamstrings & glutes – hinge or thrust", ["hamstrings", "glutes"], ["hinge", "hip_thrust"]),
      slot("Quads – leg press / extension", ["quads"], ["knee_extension", "squat"]),
      slot("Hamstrings – leg curl", ["hamstrings"], ["knee_flexion"]),
      slot("Calves – bent-knee raise", ["calves_bent"], ["calf_raise"], true),
      slot("Core – plank / anti-rotation", ["core_stability"], ["core_hold"], true),
    ],
  },
];
