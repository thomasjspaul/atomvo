import { MOVEMENTS, MUSCLE_TARGETS, cleanCriteria } from "../shared/muscles";
import type { Env } from "./env";
import type { EstimatedItem, Macros } from "../shared/types";

const COHERE_URL = "https://api.cohere.com/v2/chat";

export interface MealEstimate {
  title: string;
  items: EstimatedItem[];
  totals: Macros;
  confidence: number; // 0..1
  assumptions: string;
  needs_clarification: string | null;
  configured: boolean; // false when no API key -> caller should treat as a manual draft
}

const EMPTY_TOTALS: Macros = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

function sumItems(items: EstimatedItem[]): Macros {
  return items.reduce(
    (a, it) => ({
      calories: a.calories + (it.calories || 0),
      protein_g: a.protein_g + (it.protein_g || 0),
      carbs_g: a.carbs_g + (it.carbs_g || 0),
      fat_g: a.fat_g + (it.fat_g || 0),
    }),
    { ...EMPTY_TOTALS },
  );
}

async function callCohere(
  env: Env,
  model: string,
  messages: unknown[],
  schema: { name: string; schema: Record<string, unknown> },
  opts: { timeoutMs?: number; strict?: boolean } = {},
): Promise<Record<string, unknown>> {
  const res = await fetch(COHERE_URL, {
    method: "POST",
    signal: opts.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.COHERE_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      // strict=false: plain JSON mode, no schema-constrained decoding (fallback for 5xx).
      response_format:
        opts.strict === false ? { type: "json_object" } : { type: "json_object", schema: schema.schema },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Cohere ${res.status}: ${body.slice(0, 500)}`);
  }
  const data = (await res.json()) as {
    message?: { content?: Array<{ type?: string; text?: string }> };
  };
  const content = data.message?.content?.find((p) => p.type === "text")?.text ?? "{}";
  try {
    return JSON.parse(content) as Record<string, unknown>;
  } catch (e) {
    // Plain JSON mode can wrap the object in a code fence or a sentence.
    const i = content.indexOf("{");
    const j = content.lastIndexOf("}");
    if (i >= 0 && j > i) return JSON.parse(content.slice(i, j + 1)) as Record<string, unknown>;
    throw e;
  }
}

const ITEM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    name: { type: "string" },
    qty: { type: ["number", "null"] },
    unit: { type: ["string", "null"] },
    calories: { type: "number" },
    protein_g: { type: "number" },
    carbs_g: { type: "number" },
    fat_g: { type: "number" },
  },
  required: ["name", "qty", "unit", "calories", "protein_g", "carbs_g", "fat_g"],
};

const ESTIMATE_SCHEMA = {
  name: "meal_estimate",
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      title: { type: "string", description: "3-6 word label for the meal" },
      identification: {
        type: "string",
        description:
          "Figure out exactly what this meal is BEFORE estimating macros. If a specific chain/restaurant/branded product is named or shown, state the exact product and size you matched it to. Otherwise, briefly state what you see/read.",
      },
      items: { type: "array", items: ITEM_SCHEMA },
      confidence: { type: "number", description: "0..1 overall confidence" },
      assumptions: { type: "string", description: "portion / preparation assumptions made" },
      needs_clarification: { type: ["string", "null"] },
    },
    required: [
      "title",
      "identification",
      "items",
      "confidence",
      "assumptions",
      "needs_clarification",
    ],
  },
};

function cleanItem(it: Partial<EstimatedItem>): EstimatedItem {
  return {
    name: String(it.name ?? "item"),
    qty: it.qty == null ? null : Number(it.qty),
    unit: it.unit == null ? null : String(it.unit),
    calories: Math.max(0, Number(it.calories) || 0),
    protein_g: Math.max(0, Number(it.protein_g) || 0),
    carbs_g: Math.max(0, Number(it.carbs_g) || 0),
    fat_g: Math.max(0, Number(it.fat_g) || 0),
  };
}

export async function estimateMeal(
  env: Env,
  opts: {
    text?: string | null;
    imageDataUrl?: string | null;
    memory?: string[];
    model?: string;
    knownItems?: EstimatedItem[]; // label-accurate components (e.g. scanned barcodes)
  },
): Promise<MealEstimate> {
  const model = opts.model || env.COHERE_MODEL || "command-a-plus-05-2026";
  const text = (opts.text || "").trim();
  const known = (opts.knownItems ?? []).map(cleanItem);

  // Nothing to estimate beyond the known components — skip the model entirely.
  if (known.length && !text && !opts.imageDataUrl) {
    return {
      title: known.length === 1 ? known[0].name : `${known[0].name} +${known.length - 1}`,
      items: known,
      totals: sumItems(known),
      confidence: 1,
      assumptions: "From product labels.",
      needs_clarification: null,
      configured: true,
    };
  }

  if (!env.COHERE_API_KEY) {
    return {
      title: text ? text.slice(0, 48) : known[0]?.name || "Meal",
      items: known,
      totals: sumItems(known),
      confidence: 0,
      assumptions: known.length
        ? "AI not configured — scanned items added, enter the rest manually."
        : "AI not configured — enter macros manually.",
      needs_clarification: null,
      configured: false,
    };
  }

  const memoryBlock = (opts.memory ?? []).slice(0, 40).map((m) => `- ${m}`).join("\n");
  const knownBlock = known
    .map(
      (it) =>
        `- ${it.name}: ${Math.round(it.calories)} kcal, ${Math.round(it.protein_g)}g protein, ${Math.round(it.carbs_g)}g carbs, ${Math.round(it.fat_g)}g fat`,
    )
    .join("\n");
  const system = [
    "You estimate the nutrition of a meal from a photo and/or a short description.",
    "Work in two steps, in this order:",
    "1) IDENTIFY (fill `identification` first): figure out exactly what the meal is. If the " +
      "description or photo names or shows a specific chain, restaurant, or branded product " +
      "(e.g. a Starbucks drink, a fast-food item, a packaged snack), name the exact product and " +
      "size you matched it to, and recall that product's actual published nutrition information. " +
      "Do NOT visually estimate a named branded item from scratch when you can identify it by " +
      "name — your recalled facts about it are more accurate than a guess from pixels. If it's a " +
      "home-cooked or generic meal with no identifiable product, briefly say what you see/read " +
      "instead.",
    "2) ESTIMATE (fill `items`): base the macros on what you identified in step 1 — the known " +
      "product's nutrition adjusted for any visible extras/toppings/modifications or a different " +
      "portion than implied — or, for unidentified food, your best realistic estimate for the " +
      "portion actually shown or described.",
    "When both a text description and a photo are given, the text is authoritative for brand, " +
      "product name, and any stated size or quantity (e.g. 'grande', 'footlong', '2 tacos'). Use " +
      "the photo only to check for visible extras, sauces, or a different amount than the text " +
      "states — never let the photo override an explicit brand/size/quantity typed by the user.",
    "Take your time and look carefully before committing to numbers. Once identified, prefer " +
      "decisiveness over hedging: pick the most likely match/portion and state it in `assumptions`.",
    "If the food is genuinely ambiguous even after this, still give your best estimate and put the question in `needs_clarification`.",
    known.length
      ? [
          "Some components are already measured exactly from product labels (listed below).",
          "Do NOT include those in your `items` and do NOT recount their calories — estimate ONLY the parts of the meal they do not cover.",
          "Measured components:",
          knownBlock,
        ].join("\n")
      : "",
    "Known facts about this person (use for portion sizes, default products, dietary pattern):",
    memoryBlock || "- (none yet)",
  ]
    .filter(Boolean)
    .join("\n");

  const userContent: unknown[] = [];
  if (text) userContent.push({ type: "text", text: `Description: ${text}` });
  else if (opts.imageDataUrl)
    userContent.push({ type: "text", text: "Estimate the meal in this photo." });
  else userContent.push({ type: "text", text: "Estimate the rest of this meal." });
  if (opts.imageDataUrl) {
    userContent.push({ type: "image_url", image_url: { url: opts.imageDataUrl, detail: "low" } });
  }

  const raw = await callCohere(
    env,
    model,
    [
      { role: "system", content: system },
      { role: "user", content: userContent },
    ],
    ESTIMATE_SCHEMA,
  );

  const aiItems: EstimatedItem[] = Array.isArray(raw.items)
    ? (raw.items as EstimatedItem[]).map(cleanItem)
    : [];
  const items = [...known, ...aiItems]; // measured components first, then estimated

  const identification = String(raw.identification || "").trim();
  const assumptions = String(raw.assumptions || "").trim();

  return {
    title: String(raw.title || (text ? text.slice(0, 48) : known[0]?.name || "Meal")),
    items,
    totals: sumItems(items),
    confidence: Math.min(1, Math.max(0, Number(raw.confidence) || 0)),
    assumptions: [identification, assumptions].filter(Boolean).join(" "),
    needs_clarification: raw.needs_clarification ? String(raw.needs_clarification) : null,
    configured: true,
  };
}

// ---- exercise autocomplete ---------------------------------------------

export interface ExerciseSuggestionAI {
  canonical_name: string;
  aliases: string[];
  primary_muscle: string | null;
  equipment: string | null;
  category: string | null;
  alternatives: string[];
  description: string | null;
}

const EXERCISE_SUGGEST_SCHEMA = {
  name: "exercise_suggestions",
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      suggestions: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            canonical_name: { type: "string" },
            aliases: { type: "array", items: { type: "string" } },
            primary_muscle: { type: ["string", "null"] },
            equipment: { type: ["string", "null"] },
            category: { type: ["string", "null"] },
            alternatives: { type: "array", items: { type: "string" } },
            description: { type: "string" },
          },
          required: [
            "canonical_name",
            "aliases",
            "primary_muscle",
            "equipment",
            "category",
            "alternatives",
            "description",
          ],
        },
      },
    },
    required: ["suggestions"],
  },
};

/**
 * Canonicalise a partial / misspelled exercise name to real exercise names.
 * Best-effort: returns [] with no API key or on any error — the caller falls
 * back to the seeded catalog + free text.
 */
export async function suggestExercises(
  env: Env,
  opts: {
    query: string;
    known?: string[];
    model?: string;
    limit?: number;
    /** When set, `query` is a muscle group: suggest good exercises for it instead. */
    muscle?: boolean;
    /** Wider second pass: any physical activity, described movements, rehab, sport drills. */
    wide?: boolean;
  },
): Promise<ExerciseSuggestionAI[]> {
  if (!env.COHERE_API_KEY) return [];
  const query = (opts.query || "").trim();
  if (query.length < 2) return [];
  const model = opts.model || env.COHERE_MODEL || "command-a-plus-05-2026";
  const limit = Math.min(10, Math.max(1, opts.limit ?? 8));
  const known = (opts.known ?? []).slice(0, 60);

  const system = [
    opts.muscle
      ? `Suggest up to ${limit} effective, widely used gym exercises whose primary muscle is the given muscle group, mixing equipment (barbell, dumbbell, cable, machine, bodyweight), best first.`
      : opts.wide
        ? [
            "The user is logging a workout and typed something a gym-exercise lookup could not match.",
            "Work out what physical exercise or activity they most likely mean. The query may be a",
            "nickname, brand or machine name, a misspelling, another language, a described movement",
            "('machine where you push your legs out'), a physio/rehab or mobility exercise, a yoga pose,",
            "a sport drill, a class (e.g. 'body pump') or a CrossFit/Hyrox movement.",
            `Return up to ${limit} plausible interpretations, most likely first. Always return at least one`,
            "unless the query is clearly not an exercise at all.",
          ].join(" ")
        : "You normalise a partial or misspelled exercise name (strength, cardio, mobility or sport) to real, canonical exercise names.",
    opts.muscle ? "" : `Return up to ${limit} exercises that best match the query, most likely first.`,
    opts.muscle
      ? ""
      : "Keep the specifics the user typed: equipment, attachment, grip, stance, angle, single/dual arm, machine type. The first result must be the specific variant they described (e.g. 'dual cable lat pull' → 'Dual Cable Lat Pulldown', not 'Lat Pulldown'); broader or related exercises may follow it.",
    "Use standard naming: 'Barbell Bench Press' not 'bench'; 'Romanian Deadlift' not 'rdl'.",
    "primary_muscle: one of chest, back, quads, hamstrings, glutes, shoulders, biceps, triceps, forearms, core, calves, cardio.",
    "equipment: one of barbell, dumbbell, kettlebell, cable, machine, smith, bodyweight, band, other.",
    "category: one of compound, isolation, cardio.",
    "alternatives: same-muscle substitute exercises with different equipment, as canonical names.",
    "description: one short sentence on how it's done and what it works.",
    "Only return exercises that genuinely exist. Never invent a URL.",
    known.length
      ? `Existing names in the user's list — reuse one verbatim only when it is the same exercise, not merely similar:\n${known.map((k) => `- ${k}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const raw = await callCohere(
      env,
      model,
      [
        { role: "system", content: system },
        {
          role: "user",
          content: opts.muscle ? `Muscle group: ${query}` : `Query: "${query}"`,
        },
      ],
      EXERCISE_SUGGEST_SCHEMA,
    );
    const list = Array.isArray(raw.suggestions) ? raw.suggestions : [];
    return list
      .slice(0, limit)
      .map((it): ExerciseSuggestionAI => {
        const r = (it ?? {}) as Record<string, unknown>;
        return {
          canonical_name: String(r.canonical_name ?? "").trim(),
          aliases: Array.isArray(r.aliases) ? r.aliases.map(String).slice(0, 8) : [],
          primary_muscle: r.primary_muscle ? String(r.primary_muscle) : null,
          equipment: r.equipment ? String(r.equipment) : null,
          category: r.category ? String(r.category) : null,
          alternatives: Array.isArray(r.alternatives)
            ? r.alternatives.map(String).slice(0, 6)
            : [],
          description: r.description ? String(r.description).trim().slice(0, 300) || null : null,
        };
      })
      .filter((s) => s.canonical_name.length > 1);
  } catch {
    return [];
  }
}

// ---- exercise enrichment -------------------------------------------------

export const MUSCLES = [
  "chest",
  "back",
  "quads",
  "hamstrings",
  "glutes",
  "shoulders",
  "biceps",
  "triceps",
  "core",
  "calves",
  "forearms",
  "cardio",
] as const;

export interface ExerciseEnrichment {
  description: string;
  primary_muscle: string | null;
  secondary_muscles: string[];
  /** Fine sub-groups (MUSCLE_TARGETS ids), main one first; [] when unsure. */
  targets: string[];
  /** One MOVEMENTS id, or null. */
  movement: string | null;
}

const EXERCISE_ENRICH_SCHEMA = {
  name: "exercise_enrichment",
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      description: { type: "string" },
      primary_muscle: { type: ["string", "null"] },
      secondary_muscles: { type: "array", items: { type: "string" } },
      targets: { type: "array", items: { type: "string" } },
      movement: { type: ["string", "null"] },
    },
    required: ["description", "primary_muscle", "secondary_muscles", "targets", "movement"],
  },
};

function cleanMuscle(m: unknown): string | null {
  const v = String(m ?? "").trim().toLowerCase();
  return (MUSCLES as readonly string[]).includes(v) ? v : null;
}

/**
 * One-line description + muscle groups for a strength exercise. Best-effort:
 * null with no API key or on any error — the exercise just stays un-enriched.
 */
export async function enrichExercise(
  env: Env,
  opts: { name: string; model?: string },
): Promise<ExerciseEnrichment | null> {
  if (!env.COHERE_API_KEY) return null;
  const model = opts.model || env.COHERE_MODEL || "command-a-plus-05-2026";
  const system = [
    "You describe a gym exercise for a personal workout log.",
    "description: one short sentence (max ~20 words) on how it's performed and what it trains. No safety disclaimers.",
    `primary_muscle: the single main muscle group, one of ${MUSCLES.join(", ")}.`,
    "secondary_muscles: 0-3 other groups meaningfully worked, from the same list, excluding the primary.",
    `targets: 1-4 specific muscles worked, main one first, using only these ids: ${MUSCLE_TARGETS.map(
      (t) => `${t.id} (${t.label})`,
    ).join(", ")}.`,
    `movement: the one movement pattern it is, using only these ids, or null if none fits: ${MOVEMENTS.map(
      (m) => `${m.id} (${m.label})`,
    ).join(", ")}.`,
  ].join("\n");
  try {
    const raw = await callCohere(
      env,
      model,
      [
        { role: "system", content: system },
        { role: "user", content: `Exercise: "${opts.name}"` },
      ],
      EXERCISE_ENRICH_SCHEMA,
    );
    const primary = cleanMuscle(raw.primary_muscle);
    const secondary = Array.isArray(raw.secondary_muscles)
      ? [...new Set(raw.secondary_muscles.map(cleanMuscle))]
          .filter((m): m is string => Boolean(m) && m !== primary)
          .slice(0, 3)
      : [];
    const description = String(raw.description ?? "").trim();
    if (!description && !primary) return null;
    const crit = cleanCriteria({ targets: raw.targets, movements: [raw.movement] });
    // cleanCriteria sorts by vocabulary order; keep the AI's "main one first".
    const targets = (Array.isArray(raw.targets) ? raw.targets.map(String) : [])
      .filter((id, i, arr) => crit.targets.includes(id) && arr.indexOf(id) === i)
      .slice(0, 4);
    return {
      description,
      primary_muscle: primary,
      secondary_muscles: secondary,
      targets,
      movement: crit.movements[0] ?? null,
    };
  } catch {
    return null;
  }
}

// ---- workout title -------------------------------------------------------

const SPLITS = ["Upper", "Lower", "Full body", "Cardio"];

const WORKOUT_TITLE_SCHEMA = {
  name: "workout_title",
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      split: { type: "string" },
      description: { type: "string" },
    },
    required: ["split", "description"],
  },
};

/**
 * "Upper · Chest & back push-pull" style title for a finished session.
 * Returns null on any failure so the caller can use its rule-based fallback.
 */
export async function workoutTitle(
  env: Env,
  opts: {
    model?: string;
    exercises: { name: string; primary_muscle: string | null; sets: number }[];
  },
): Promise<string | null> {
  if (!env.COHERE_API_KEY || !opts.exercises.length) return null;
  const model = opts.model || env.COHERE_MODEL || "command-a-plus-05-2026";
  const system = [
    "You name a finished gym workout for a personal log.",
    "split: exactly one of Upper, Lower, Full body, Cardio. Upper if it was mostly upper-body, Lower if mostly legs/glutes, Full body if a real mix, Cardio if mostly cardio.",
    "description: 2-5 words naming the focus, e.g. 'Chest & triceps push', 'Back and biceps', 'Quad-focused squats'. Sentence case, no trailing punctuation, don't repeat the split word.",
  ].join("\n");
  const user = opts.exercises
    .map((e) => `- ${e.name}${e.primary_muscle ? ` (${e.primary_muscle})` : ""}: ${e.sets} sets`)
    .join("\n");
  try {
    const raw = await callCohere(
      env,
      model,
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      WORKOUT_TITLE_SCHEMA,
    );
    const split = SPLITS.find(
      (x) => x.toLowerCase() === String(raw.split ?? "").trim().toLowerCase(),
    );
    const desc = String(raw.description ?? "").trim().replace(/[.!]+$/, "");
    if (!split) return null;
    return desc ? `${split} · ${desc}` : split;
  } catch {
    return null;
  }
}

// ---- coach ---------------------------------------------------------------

export interface CoachResult {
  message: string;
  memory_suggestion: string | null;
}

const COACH_SCHEMA = {
  name: "coach_feedback",
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      message: { type: "string", description: "2-3 sentences, gentle, practical, protein-first" },
      memory_suggestion: {
        type: ["string", "null"],
        description: "a durable fact worth remembering, or null",
      },
    },
    required: ["message", "memory_suggestion"],
  },
};

export async function coachFeedback(
  env: Env,
  opts: {
    model?: string;
    goal: string;
    coachStyle: string;
    focusMode: boolean;
    localTime: string;
    hoursLeft: number;
    totals: Macros;
    calorieTarget: number | null;
    proteinTarget: number | null;
    recentSummary: string;
    memory: string[];
    justLogged: string;
  },
): Promise<CoachResult | null> {
  if (!env.COHERE_API_KEY) return null;
  const model = opts.model || env.COHERE_MODEL || "command-a-plus-05-2026";

  const lengthHint =
    opts.coachStyle === "brief"
      ? "One short sentence."
      : opts.coachStyle === "detailed"
        ? "Up to 4 sentences."
        : "2-3 sentences.";

  const system = [
    "You are a calm, non-judgemental nutrition coach inside a food-tracking app.",
    `The user's goal is ${opts.goal.replace("_", " ")}. Protein is the priority; hitting the calorie floor matters more than staying under it.`,
    "Never shame or use failure framing. Use ranges, not exact prescriptions. Suggest concrete next foods that fit their known preferences and staples.",
    opts.focusMode ? "Focus mode is on: talk only about protein and one concrete next step." : "",
    lengthHint,
    "If you notice a stable fact worth remembering (a go-to meal and its macros, a dislike, a schedule pattern), put it in memory_suggestion; otherwise null.",
    "Known facts about this person:",
    opts.memory.slice(0, 40).map((m) => `- ${m}`).join("\n") || "- (none yet)",
  ]
    .filter(Boolean)
    .join("\n");

  const user = [
    `Local time: ${opts.localTime}. About ${opts.hoursLeft}h left in the tracking day.`,
    `Just logged: ${opts.justLogged}`,
    `Today so far: ${Math.round(opts.totals.calories)} kcal, ${Math.round(opts.totals.protein_g)} g protein, ${Math.round(opts.totals.carbs_g)} g carbs, ${Math.round(opts.totals.fat_g)} g fat.`,
    opts.calorieTarget
      ? `Targets: ${opts.calorieTarget} kcal, ${opts.proteinTarget} g protein. Remaining: ${Math.round(opts.calorieTarget - opts.totals.calories)} kcal, ${Math.round((opts.proteinTarget ?? 0) - opts.totals.protein_g)} g protein.`
      : "No targets set yet.",
    `Recent days: ${opts.recentSummary}`,
  ].join("\n");

  try {
    const raw = await callCohere(
      env,
      model,
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      COACH_SCHEMA,
    );
    const sug = typeof raw.memory_suggestion === "string" ? raw.memory_suggestion.trim() : "";
    return {
      message: String(raw.message || "").trim(),
      // models sometimes emit the literal string "null"/"none" instead of JSON null
      memory_suggestion: sug && !/^(null|none|n\/?a|-)$/i.test(sug) ? sug : null,
    };
  } catch {
    return null; // coaching is best-effort; never block a log on it
  }
}

// ---- set coach -----------------------------------------------------------

const SET_COACH_SCHEMA = {
  name: "set_coach",
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      action: { type: "string", enum: ["up", "hold", "down", "done"] },
      weight: { type: ["number", "null"], description: "weight for the next set; null if bodyweight or done" },
      reps: { type: ["string", "null"], description: "rep target for the next set, e.g. 8-10; null if done" },
      message: { type: "string", description: "2-3 short sentences" },
    },
    required: ["action", "weight", "reps", "message"],
  },
};

export interface SetCoachAI {
  action: "up" | "hold" | "down" | "done";
  weight: number | null; // in the units asked for
  reps: string | null;
  message: string;
}

/** Between-sets coaching from a plain-text brief. null with no API key or on any failure. */
export async function setCoach(
  env: Env,
  opts: { model?: string; unit: "lb" | "kg"; goal: string; notes: string | null; brief: string },
): Promise<SetCoachAI | null> {
  if (!env.COHERE_API_KEY) return null;
  const model = opts.model || env.COHERE_MODEL || "command-a-plus-05-2026";
  const system = [
    "You are a strength coach talking to a lifter who is resting between sets. Decide what they should do on the NEXT set of this exercise.",
    `Goal: ${opts.goal}. They follow double progression: stay at a weight and add reps until every set reaches the top of the rep range at RPE 9 or easier, then add the smallest weight step. Working sets should land around RPE 8-9 unless the goal says otherwise. When the plan gives a rep range, it wins over the goal's usual range.`,
    ...(opts.notes
      ? [`In their own words, what they want from training: "${opts.notes}". Let it shape your advice where it's relevant to this exercise.`]
      : []),
    "RPE 10 = nothing left, 9 = one rep left, 8 = two left, 7 = three left. A missing RPE means it wasn't recorded; don't guess it.",
    "Use what the sets show: how reps and RPE changed from set to set, how today compares with previous sessions, and fatigue from exercises already done today.",
    "action: up = add weight, hold = same weight, down = reduce weight, done = stop this exercise and move on.",
    `weight: in ${opts.unit}, a weight that can really be loaded (${opts.unit === "lb" ? "5 lb steps, 2.5 lb for small lifts" : "2.5 kg steps, 1-2 kg for small lifts"}). Change it by one step, two at most.`,
    "message: 2-3 short sentences, speaking to them as 'you'. Say what you see in the sets (use their numbers), then what to do and one useful cue (rest time, tempo, where to stop). Weight and reps in the message must match the fields. No greeting, no generic praise, no medical advice.",
  ].join("\n");
  try {
    const raw = await callCohere(
      env,
      model,
      [
        { role: "system", content: system },
        { role: "user", content: opts.brief },
      ],
      SET_COACH_SCHEMA,
      { timeoutMs: 25_000 },
    );
    const action = (["up", "hold", "down", "done"] as const).find((a) => a === raw.action);
    const message = String(raw.message ?? "").trim();
    if (!action || !message) return null;
    const weight = Number(raw.weight);
    const reps = String(raw.reps ?? "").trim().replace(/\s*(?:-|to)\s*/, "–");
    return {
      action,
      weight: raw.weight != null && Number.isFinite(weight) && weight > 0 ? weight : null,
      reps: /^\d+(–\d+)?\+?$/.test(reps) ? reps : null,
      message,
    };
  } catch (e) {
    console.warn("set coach failed", e);
    return null;
  }
}

// ---- exercise-name cleanup ------------------------------------------------

const EXERCISE_CLEANUP_SCHEMA = {
  name: "exercise_cleanup",
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      groups: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            name: { type: "string" },
            members: { type: "array", items: { type: "string" } },
            reason: { type: "string" },
          },
          required: ["name", "members", "reason"],
        },
      },
    },
    required: ["groups"],
  },
};

export type ExerciseCleanupGroupAI = { name: string; members: string[]; reason: string };

/**
 * Suggest merges/renames for one batch of logged exercise names. Conservative: only
 * spelling/wording variants of the SAME movement on the SAME equipment are merged.
 * Retries 5xx/timeouts until `deadline` (ms epoch), the last try in plain JSON mode.
 * Throws when every attempt fails; [] with no API key.
 */
export async function suggestExerciseCleanup(
  env: Env,
  opts: { logged: Array<{ name: string; sessions: number }>; model?: string; deadline: number },
): Promise<ExerciseCleanupGroupAI[]> {
  if (!env.COHERE_API_KEY) return [];
  const model = opts.model || env.COHERE_MODEL || "command-a-plus-05-2026";
  const system = [
    "You tidy exercise names in a personal workout log so the same exercise is always logged under one name.",
    "Return groups. Each group: `members` = logged names (copied EXACTLY from the list) that are the same exercise,",
    "`name` = the clean name to use for all of them, `reason` = a few words on why.",
    "Rules:",
    "- Only merge names that are the SAME movement with the SAME equipment and variation: typos, plurals, word order,",
    "  abbreviations (DB = dumbbell, BB = barbell, OHP = overhead press), missing punctuation.",
    "- NEVER merge different equipment (dumbbell vs barbell vs machine vs cable vs smith) or different variations",
    "  (incline vs flat, seated vs standing, Romanian vs conventional deadlift, chest-supported vs bent-over).",
    "  When unsure, leave them separate.",
    "- A single name may form its own group if it is badly written (typo, broken apostrophe like \"captain s\", odd case);",
    "  then `name` is the corrected spelling. Skip names that are already fine.",
    "- For `name`, use a clear, conventional gym name in Title Case (e.g. \"Romanian Deadlift\", \"Lat Pulldown\").",
    "- Keep `reason` to a few words. Leave out names that need no change; an empty list is fine.",
    "- Each logged name may appear in at most one group.",
  ].join("\n");
  const user = ["Logged names (sessions):", ...opts.logged.map((l) => `- ${l.name} (${l.sessions})`)].join(
    "\n",
  );
  const messages = [
    { role: "system", content: system },
    {
      role: "user",
      content: `${user}\n\nAnswer with JSON only: {"groups":[{"name":"...","members":["..."],"reason":"..."}]}`,
    },
  ];
  // Cohere sometimes 500s/times out on structured answers: retry while time allows, the
  // last try in plain JSON mode (no schema-constrained decoding). 4xx isn't retried.
  let raw: Record<string, unknown> | null = null;
  let lastErr: unknown = new Error("AI request timed out");
  for (let attempt = 0; attempt < 3; attempt++) {
    const left = opts.deadline - Date.now();
    if (left < 5_000) break;
    try {
      raw = await callCohere(env, model, messages, EXERCISE_CLEANUP_SCHEMA, {
        timeoutMs: Math.min(40_000, left),
        strict: attempt < 2 && left > 20_000,
      });
      break;
    } catch (e) {
      lastErr = e;
      const err = e as Error;
      const retryable =
        err.name === "TimeoutError" || /Cohere 5\d\d/.test(err.message) || e instanceof SyntaxError;
      if (!retryable) throw e;
    }
  }
  if (!raw) throw lastErr;
  const groups = Array.isArray(raw.groups) ? raw.groups : [];
  return groups
    .map((g) => {
      const o = (g ?? {}) as Record<string, unknown>;
      return {
        name: String(o.name ?? "").trim(),
        members: Array.isArray(o.members) ? o.members.map(String) : [],
        reason: String(o.reason ?? "").trim(),
      };
    })
    .filter((g) => g.name && g.members.length);
}
