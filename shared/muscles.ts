// Finer muscle sub-groups and movement patterns for muscle-based baseline
// slots ("Upper chest – incline press"). The catalog only stores one coarse
// primary_muscle per exercise, so sub-groups and the movement pattern are
// derived from the exercise name by the rules below. Deterministic and free,
// and it covers exercises added later too. An exercise the rules can't place
// falls back to its coarse primary_muscle when matched against a slot.

export interface MuscleTarget {
  id: string;
  label: string;
  /** Coarse group (MUSCLE_GROUPS) used as the fallback for untagged exercises. */
  group: string;
  /** Section heading in pickers. */
  area: "Chest" | "Back" | "Shoulders" | "Arms" | "Legs" | "Calves" | "Core" | "Neck" | "Cardio";
}

export const MUSCLE_TARGETS: MuscleTarget[] = [
  { id: "upper_chest", label: "Upper chest", group: "chest", area: "Chest" },
  { id: "mid_chest", label: "Mid chest", group: "chest", area: "Chest" },
  { id: "lower_chest", label: "Lower chest", group: "chest", area: "Chest" },
  { id: "lats", label: "Lats", group: "back", area: "Back" },
  { id: "upper_back", label: "Upper back & rhomboids", group: "back", area: "Back" },
  { id: "traps", label: "Upper traps", group: "back", area: "Back" },
  { id: "lower_back", label: "Lower back", group: "back", area: "Back" },
  { id: "front_delts", label: "Front delts", group: "shoulders", area: "Shoulders" },
  { id: "side_delts", label: "Side delts", group: "shoulders", area: "Shoulders" },
  { id: "rear_delts", label: "Rear delts", group: "shoulders", area: "Shoulders" },
  { id: "rotator_cuff", label: "Rotator cuff", group: "shoulders", area: "Shoulders" },
  { id: "serratus", label: "Serratus anterior", group: "shoulders", area: "Shoulders" },
  { id: "biceps", label: "Biceps", group: "biceps", area: "Arms" },
  { id: "brachialis", label: "Brachialis (hammer)", group: "biceps", area: "Arms" },
  { id: "triceps_long", label: "Triceps long head", group: "triceps", area: "Arms" },
  { id: "triceps_lateral", label: "Triceps lateral & medial", group: "triceps", area: "Arms" },
  { id: "forearms", label: "Forearms & grip", group: "forearms", area: "Arms" },
  { id: "quads", label: "Quads", group: "quads", area: "Legs" },
  { id: "hamstrings", label: "Hamstrings", group: "hamstrings", area: "Legs" },
  { id: "glutes", label: "Glutes", group: "glutes", area: "Legs" },
  { id: "abductors", label: "Hip abductors", group: "glutes", area: "Legs" },
  { id: "adductors", label: "Adductors", group: "glutes", area: "Legs" },
  { id: "calves_straight", label: "Calves, straight-knee (gastrocnemius)", group: "calves", area: "Calves" },
  { id: "calves_bent", label: "Calves, bent-knee (soleus)", group: "calves", area: "Calves" },
  { id: "tibialis", label: "Tibialis", group: "calves", area: "Calves" },
  { id: "abs", label: "Abs (flexion)", group: "core", area: "Core" },
  { id: "obliques", label: "Obliques (rotation & side bend)", group: "core", area: "Core" },
  { id: "core_stability", label: "Core stability (plank, anti-rotation)", group: "core", area: "Core" },
  { id: "hip_flexors", label: "Hip flexors (psoas, iliacus)", group: "core", area: "Core" },
  // No coarse group: untagged exercises never fall back into a neck slot.
  { id: "neck", label: "Neck", group: "neck", area: "Neck" },
  { id: "cardio", label: "Cardio & conditioning", group: "cardio", area: "Cardio" },
];

export interface Movement {
  id: string;
  label: string;
}

export const MOVEMENTS: Movement[] = [
  { id: "horizontal_press", label: "Flat press" },
  { id: "incline_press", label: "Incline press" },
  { id: "decline_press", label: "Decline press & dips" },
  { id: "vertical_press", label: "Overhead press" },
  { id: "chest_fly", label: "Chest fly" },
  { id: "horizontal_pull", label: "Row (horizontal pull)" },
  { id: "vertical_pull", label: "Pulldown & pull-up (vertical pull)" },
  { id: "straight_arm", label: "Straight-arm pulldown & pullover" },
  { id: "rear_delt", label: "Rear-delt fly & face pull" },
  { id: "lateral_raise", label: "Lateral raise" },
  { id: "front_raise", label: "Front raise" },
  { id: "upright_row", label: "Upright row" },
  { id: "shrug", label: "Shrug" },
  { id: "shoulder_rotation", label: "External & internal rotation" },
  { id: "scap_protraction", label: "Scapular protraction (push-up plus, serratus punch)" },
  { id: "curl", label: "Biceps curl" },
  { id: "hammer_curl", label: "Hammer & reverse curl" },
  { id: "overhead_extension", label: "Overhead triceps extension" },
  { id: "triceps_extension", label: "Pushdown, skull crusher & kickback" },
  { id: "squat", label: "Squat & leg press" },
  { id: "hinge", label: "Hip hinge (deadlift, RDL, back extension)" },
  { id: "single_leg", label: "Lunge, split squat & step-up" },
  { id: "hip_thrust", label: "Hip thrust & bridge" },
  { id: "knee_extension", label: "Leg extension" },
  { id: "knee_flexion", label: "Leg curl" },
  { id: "hip_abduction", label: "Hip abduction" },
  { id: "hip_adduction", label: "Hip adduction" },
  { id: "glute_kickback", label: "Glute kickback" },
  { id: "calf_raise", label: "Calf raise" },
  { id: "core_flexion", label: "Crunch, sit-up & rollout" },
  { id: "hip_flexion", label: "Leg raise & hip flexion" },
  { id: "core_rotation", label: "Rotation & side bend" },
  { id: "core_hold", label: "Plank & anti-rotation" },
  { id: "loaded_carry", label: "Loaded carry" },
  { id: "neck", label: "Neck flexion & extension" },
  { id: "grip", label: "Wrist & grip" },
  { id: "power", label: "Power, Olympic & jumps" },
  { id: "cardio", label: "Cardio" },
];

const TARGET_BY_ID = new Map(MUSCLE_TARGETS.map((t) => [t.id, t]));
const MOVEMENT_BY_ID = new Map(MOVEMENTS.map((m) => [m.id, m]));

export const targetLabel = (id: string) => TARGET_BY_ID.get(id)?.label ?? id;
export const movementLabel = (id: string) => MOVEMENT_BY_ID.get(id)?.label ?? id;

/** What a muscle slot accepts. Empty list = no restriction on that axis. */
export interface SlotCriteria {
  targets: string[];
  movements: string[];
  /** "If you have time" slot; absent/false = a key slot. */
  optional?: boolean;
}

/**
 * Key by default: the big muscles trained by compound lifts, which keep a
 * routine strong when time is short. Everything else defaults to optional
 * (smaller muscles and accessories, worth adding when there's time).
 */
const KEY_TARGETS = new Set([
  "upper_chest",
  "mid_chest",
  "lower_chest",
  "lats",
  "upper_back",
  "front_delts",
  "side_delts",
  "quads",
  "hamstrings",
  "glutes",
]);
export const isKeyTarget = (id: string) => KEY_TARGETS.has(id);

export interface ExerciseTags {
  targets: string[];
  movement: string | null;
}

/** Keep only known ids, de-duplicated, in vocabulary order. */
export function cleanCriteria(raw: unknown): SlotCriteria {
  const o = (raw ?? {}) as Record<string, unknown>;
  const pick = (v: unknown, known: Map<string, unknown>, order: { id: string }[]) => {
    const set = new Set(Array.isArray(v) ? v.map(String).filter((x) => known.has(x)) : []);
    return order.map((x) => x.id).filter((id) => set.has(id));
  };
  const out: SlotCriteria = {
    targets: pick(o.targets, TARGET_BY_ID, MUSCLE_TARGETS),
    movements: pick(o.movements, MOVEMENT_BY_ID, MOVEMENTS),
  };
  if (o.optional === true) out.optional = true;
  return out;
}

const has = (n: string, ...words: string[]) => words.some((w) => n.includes(w));
const word = (n: string, w: string) => new RegExp(`(^| )${w}( |$)`).test(n);

/**
 * Tag one exercise from its name (and coarse primary muscle as a hint).
 * Rules run most-specific first; the first match wins.
 */
export function tagExercise(name: string, primaryMuscle: string | null): ExerciseTags {
  const n = ` ${name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
  const pm = primaryMuscle ?? "";
  const t = (movement: string | null, ...targets: string[]): ExerciseTags => ({
    targets,
    movement,
  });

  if (pm === "cardio") return t("cardio", "cardio");

  // ---- calves & shins
  if (has(n, "tibialis")) return t("calf_raise", "tibialis");
  if (has(n, "calf")) {
    return has(n, "seated", "bent knee", "bent-knee")
      ? t("calf_raise", "calves_bent")
      : t("calf_raise", "calves_straight");
  }
  if (has(n, "jump rope")) return t("cardio", "calves_straight", "cardio");

  // ---- grip & forearms
  if (has(n, "wrist", "grip trainer", "plate pinch", "dead hang", "towel")) {
    return t("grip", "forearms");
  }
  if (has(n, "carry", "farmer", "suitcase", "waiter", "yoke walk")) {
    return has(n, "overhead", "waiter")
      ? t("loaded_carry", "core_stability", "front_delts", "traps")
      : has(n, "suitcase", "single arm")
        ? t("loaded_carry", "obliques", "forearms", "core_stability")
        : has(n, "front rack", "goblet")
          ? t("loaded_carry", "core_stability", "upper_back")
          : t("loaded_carry", "forearms", "traps", "core_stability");
  }

  // ---- neck (before any "press" rule; "behind the neck press" is a shoulder press)
  if ((has(n, "neck") && !has(n, "behind the neck")) || has(n, "chin tuck")) {
    return t("neck", "neck");
  }

  // ---- serratus / scapular protraction
  if (has(n, "push up plus", "scap push up", "scapular push up", "serratus", "scap punch")) {
    return t("scap_protraction", "serratus");
  }

  // ---- hamstrings / hinge / glutes
  if (has(n, "leg curl", "hamstring curl", "nordic", "glute ham")) {
    return t("knee_flexion", "hamstrings");
  }
  if (has(n, "hip thrust", "glute bridge", "frog pump", "bridge")) return t("hip_thrust", "glutes", "hamstrings");
  if (has(n, "abduction", "clamshell", "lateral walk", "fire hydrant")) return t("hip_abduction", "abductors", "glutes");
  if (has(n, "adduction", "copenhagen")) {
    return has(n, "plank") ? t("core_hold", "adductors", "core_stability") : t("hip_adduction", "adductors");
  }
  if (has(n, "kickback", "donkey kick") && !has(n, "triceps", "tricep")) return t("glute_kickback", "glutes");
  if (has(n, "romanian", " rdl ", "stiff leg", "good morning", "pull through")) {
    return t("hinge", "hamstrings", "glutes", "lower_back");
  }
  if (has(n, "back extension", "hip extension", "hyperextension", "superman")) {
    return t("hinge", "lower_back", "glutes", "hamstrings");
  }
  if (has(n, "kettlebell swing")) return t("hinge", "glutes", "hamstrings");
  if (has(n, "snatch", "clean", "box jump", "jump squat") && !has(n, "press")) {
    return has(n, "deadlift") ? t("hinge", "glutes", "hamstrings", "lower_back", "traps") : t("power", "quads", "glutes");
  }
  if (has(n, "rack pull")) return t("hinge", "lower_back", "traps", "glutes");
  if (has(n, "deadlift")) {
    return has(n, "sumo")
      ? t("hinge", "glutes", "adductors", "quads")
      : has(n, "trap bar")
        ? t("hinge", "glutes", "quads", "hamstrings")
        : t("hinge", "glutes", "hamstrings", "lower_back");
  }

  // ---- quads
  if (has(n, "leg extension")) return t("knee_extension", "quads");
  if (has(n, "lunge", "split squat", "step up", "step down", "pistol", "lateral lunge")) {
    return t("single_leg", "quads", "glutes");
  }
  if (has(n, "thruster", "wall ball")) return t("power", "quads", "front_delts");
  if (has(n, "wall sit")) return t("squat", "quads");
  if (has(n, "sled push")) return t("power", "quads", "glutes");
  if (has(n, "squat", "leg press")) {
    return has(n, "sumo") ? t("squat", "quads", "glutes", "adductors") : t("squat", "quads", "glutes");
  }

  // ---- core
  if (has(n, "hanging leg raise", "hanging knee raise", "lying leg raise", "toes to bar", "captain", "l sit", "flutter", "pike lift", "stability ball pike", "hip flexor", "psoas", "knee drive", "mountain climber", "v up")) {
    return has(n, "l sit")
      ? t("hip_flexion", "hip_flexors", "core_stability", "abs")
      : t("hip_flexion", "hip_flexors", "abs");
  }
  if (has(n, "bear crawl")) return t("core_hold", "core_stability", "serratus");
  if (has(n, "pilates")) return t("core_hold", "core_stability");
  if (has(n, "pallof", "plank", "dead bug", "bird dog", "hollow", "stir the pot", "renegade")) {
    return has(n, "renegade") ? t("horizontal_pull", "upper_back", "lats", "core_stability") : t("core_hold", "core_stability");
  }
  if (has(n, "twist", "woodchop", "side bend", "windmill", "rotation") && pm === "core") {
    return t("core_rotation", "obliques");
  }
  if (has(n, "landmine rotation")) return t("core_rotation", "obliques");
  if (has(n, "bicycle crunch", "heel tap")) return t("core_flexion", "abs", "obliques");
  if (has(n, "crunch", "sit up", "leg raise", "knee raise", "rollout", "ab wheel", "pike", "slam", "dragon flag")) {
    if (has(n, "push up")) return t("vertical_press", "front_delts", "triceps_lateral");
    return t("core_flexion", "abs");
  }

  // ---- rotator cuff & shoulders
  if (has(n, "external rotation", "internal rotation", "cuban press")) {
    return t("shoulder_rotation", "rotator_cuff", "rear_delts");
  }
  if (has(n, "face pull", "pull apart")) return t("rear_delt", "rear_delts", "upper_back");
  if (has(n, "rear delt", "reverse fly", "reverse pec deck", "reverse pec")) {
    return has(n, "row") ? t("horizontal_pull", "rear_delts", "upper_back") : t("rear_delt", "rear_delts", "upper_back");
  }
  if (has(n, "lateral raise", "y raise", "side raise")) return t("lateral_raise", "side_delts");
  if (has(n, "front raise")) return t("front_raise", "front_delts");
  if (has(n, "upright row")) return t("upright_row", "side_delts", "traps");
  if (has(n, "shrug")) return t("shrug", "traps");
  if (has(n, "halo", "get up")) return t("core_hold", "front_delts", "core_stability");

  // ---- triceps
  if (has(n, "overhead") && has(n, "extension", "triceps", "tricep")) return t("overhead_extension", "triceps_long");
  if (has(n, "skull crusher", "jm press", "tate press", "pushdown", "push down", "kickback", "triceps extension", "tricep extension")) {
    return t("triceps_extension", "triceps_lateral", "triceps_long");
  }
  if (has(n, "close grip bench", "close grip push up")) return t("horizontal_press", "triceps_lateral", "mid_chest");
  if (has(n, "bench dip", "triceps dip", "machine dip")) return t("decline_press", "triceps_lateral", "lower_chest");
  if (word(n, "dip") || word(n, "dips")) return t("decline_press", "lower_chest", "triceps_lateral", "front_delts");

  // ---- biceps
  if (has(n, "hammer curl", "reverse curl", "zottman")) return t("hammer_curl", "brachialis", "forearms");
  if (has(n, "chin up hold")) return t("vertical_pull", "biceps", "lats");
  if (has(n, "curl")) return t("curl", "biceps");

  // ---- back pulls
  if (has(n, "straight arm", "pullover")) {
    return has(n, "pullover") ? t("straight_arm", "lats", "mid_chest", "serratus") : t("straight_arm", "lats");
  }
  if (has(n, "pulldown", "pull up", "pullup", "chin up", "chinup", "rack chin", "pull down")) {
    return t("vertical_pull", "lats", "biceps");
  }
  if (has(n, "row")) {
    return has(n, "wide grip", "rear delt")
      ? t("horizontal_pull", "upper_back", "rear_delts", "lats")
      : has(n, "single arm", "one arm", "kroc", "meadows")
        ? t("horizontal_pull", "lats", "upper_back")
        : t("horizontal_pull", "upper_back", "lats");
  }

  // ---- chest & pressing
  if (has(n, "fly", "flye", "pec deck", "svend", "crossover")) {
    return has(n, "low to high", "incline")
      ? t("chest_fly", "upper_chest")
      : has(n, "high to low", "decline")
        ? t("chest_fly", "lower_chest")
        : t("chest_fly", "mid_chest");
  }
  if (has(n, "overhead press", "shoulder press", "military", "arnold", "push press", "z press", "behind the neck", "handstand", "pike push up", "clean and press", "overhead band press")) {
    return t("vertical_press", "front_delts", "side_delts", "triceps_lateral");
  }
  if (has(n, "landmine press")) return t("incline_press", "upper_chest", "front_delts", "serratus");
  if (has(n, "landmine shoulder press")) return t("vertical_press", "front_delts");
  if (has(n, "incline") && has(n, "press", "push up")) {
    // An incline push-up is the easier, lower-chest-biased variation.
    return has(n, "push up") ? t("decline_press", "lower_chest", "triceps_lateral") : t("incline_press", "upper_chest", "front_delts");
  }
  if (has(n, "decline") && has(n, "push up")) return t("incline_press", "upper_chest", "front_delts");
  if (has(n, "decline") && has(n, "press")) return t("decline_press", "lower_chest", "triceps_lateral");
  if (has(n, "bench", "chest press", "floor press", "push up", "pushup")) {
    return t("horizontal_press", "mid_chest", "front_delts", "triceps_lateral");
  }

  return { targets: [], movement: null };
}

/** Does an exercise fit a muscle slot? Untagged exercises fall back to their coarse muscle. */
export function matchesSlot(
  tags: ExerciseTags,
  primaryMuscle: string | null,
  slot: SlotCriteria,
): boolean {
  if (!slot.targets.length && !slot.movements.length) return false;
  if (slot.movements.length && !(tags.movement && slot.movements.includes(tags.movement))) {
    return false;
  }
  if (!slot.targets.length) return true;
  if (tags.targets.length) return tags.targets.some((x) => slot.targets.includes(x));
  // No sub-group tags: accept when the coarse muscle is one of the slot's groups.
  const groups = new Set(slot.targets.map((id) => TARGET_BY_ID.get(id)?.group));
  return !!primaryMuscle && groups.has(primaryMuscle);
}

/** Short default label for a slot: "Upper chest · Incline press". */
export function defaultSlotLabel(slot: SlotCriteria): string {
  const parts = [
    slot.targets.slice(0, 2).map(targetLabel).join(" & "),
    slot.movements.slice(0, 2).map(movementLabel).join(" / "),
  ].filter(Boolean);
  return parts.join(" · ") || "Muscle slot";
}
