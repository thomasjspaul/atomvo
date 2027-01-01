import type { LiftGoal } from "./liftGoals";
import type { SlotCriteria } from "./muscles";
export type { SlotCriteria } from "./muscles";

// Types shared between the Worker API and the React client.
// Keep this file dependency-free.

export type MealSource = "photo" | "text" | "favourite" | "manual" | "barcode";
export type TargetBasis = "manual" | "calculator" | "adaptive" | "tracked";
export type TdeeBasis = "formula" | "adaptive" | "tracked";
export type MemoryStatus = "active" | "archived" | "suggested";
export type WeightSource =
  | "manual"
  | "wyze_ha"
  | "wyze_scale" // full .xlsx export from the Wyze app
  | "health_connect"
  | "other";

export interface Macros {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface EstimatedItem extends Macros {
  name: string;
  qty: number | null;
  unit: string | null;
}

export interface Entry extends Macros {
  id: string;
  occurred_at: string;
  tracking_date: string;
  source: MealSource;
  title: string | null;
  user_text: string | null;
  photo_key: string | null;
  photo_url: string | null;
  confidence: number | null;
  items: EstimatedItem[];
  assumptions: string | null;
  edited: boolean;
  created_at: string;
  creatine_g: number | null; // manual, not AI-estimated
}

export interface CoachMessage {
  id: string;
  entry_id: string | null;
  tracking_date: string;
  text: string;
  created_at: string;
}

export interface Target {
  id: string;
  effective_date: string;
  calorie_target: number;
  protein_target_g: number;
  tdee_estimate: number | null;
  basis: TargetBasis;
  surplus_kcal: number;
  trend_weight_kg: number | null;
  note: string | null;
  created_at: string;
}

export interface DayResponse {
  tracking_date: string;
  target: Target | null;
  totals: Macros;
  remaining: { calories: number; protein_g: number };
  entries: Entry[];
  coach_messages: CoachMessage[];
  hours_left_in_day: number;
  energy: DayEnergy | null;
  hydration: DayHydration | null;
}

export interface Favourite extends Macros {
  id: string;
  name: string;
  use_count: number;
  last_used_at: string | null;
  created_at: string;
  creatine_g: number | null;
}

export interface Weight {
  id: string;
  measured_at: string;
  tracking_date: string;
  weight_kg: number;
  body_fat_pct: number | null;
  bmr_kcal: number | null;
  muscle_mass_kg: number | null;
  source: WeightSource;
  created_at: string;
  // extended body composition — populated only from the Wyze .xlsx import
  bmi: number | null;
  muscle_mass_pct: number | null;
  lean_mass_kg: number | null;
  fat_mass_kg: number | null;
  bone_mass_kg: number | null;
  body_water_pct: number | null;
  protein_pct: number | null;
  visceral_fat: number | null;
  metabolic_age: number | null;
  skeletal_muscle_pct: number | null;
  subcutaneous_fat_pct: number | null;
}

export interface WeightTrendPoint {
  date: string;
  weight_kg: number | null; // raw measurement that day, if any
  trend_kg: number; // smoothed
}

export interface MemoryNote {
  id: string;
  text: string;
  category: string | null;
  status: MemoryStatus;
  origin: "user" | "ai";
  source_entry_id: string | null;
  created_at: string;
}

export interface Settings {
  timezone: string;
  day_rollover_hour: number;
  units: "imperial" | "metric";
  sex: "male" | "female" | null;
  birthdate: string | null;
  height_cm: number | null;
  activity_multiplier: number;
  goal: "muscle_gain" | "recomp";
  surplus_kcal: number;
  protein_g_per_kg: number;
  bmr_source: "mifflin" | "scale";
  adaptive_enabled: boolean;
  cohere_model: string;
  coach_style: "off" | "brief" | "balanced" | "detailed";
  focus_mode: boolean;
  target_mode: "auto" | "manual";
  manual_calorie_target: number | null;
  manual_protein_target: number | null;
  protein_mode: "per_kg" | "fixed";
  tdee_basis: TdeeBasis; // deprecated, unused
  hydration_target_ml: number; // 0 = hydration tracking off
  bmr_kcal: number | null; // resting BMR — entered or synced; calorie target = this + surplus_kcal
  bmr_mode: "manual" | "calculated" | "synced"; // which BMR source the calculated target uses
  current_gym_id: string | null; // scalar pointer into the gyms table; null = none picked
  start_page: StartPage; // which tab "/" opens
  lift_goal: LiftGoal | null; // what the gym coach trains them for; null = not set
  lift_notes: string | null; // free text for the gym coach
}

export const START_PAGES = ["food", "gym", "favourites", "progress", "memory"] as const;
export type StartPage = (typeof START_PAGES)[number];

export interface HydrationEntry {
  id: string;
  occurred_at: string;
  ml: number; // counts toward the goal
  volume_ml: number; // actual amount in the cup
  kind: "water" | "caffeine";
}

export interface DayHydration {
  total_ml: number;
  target_ml: number;
  entries: HydrationEntry[];
}

export interface DayEnergy {
  active_kcal: number | null;
  total_kcal: number | null;
  steps: number | null;
  bmr_kcal: number | null;
  burned_kcal: number | null; // total_kcal, else active_kcal + resting BMR, else BMR (assumed floor)
  net_kcal: number | null; // intake − burned_kcal
  basis: "measured" | "estimated"; // 'estimated' = no activity synced, burn assumed = BMR
  updated_at: string | null; // last Health Connect sync for this day
}

export interface StatsResponse {
  range_days: number;
  daily: Array<{
    date: string;
    calories: number;
    protein_g: number;
    calorie_target: number | null;
    protein_target_g: number | null;
    bmr_kcal: number | null; // BMR recorded on the target active that day
    water_ml: number; // total hydration counted toward the goal
    burned_kcal: number | null;
    steps: number | null;
    logged: boolean;
  }>;
  water_target_ml: number; // current hydration target (historical target isn't stored)
  weight_trend: WeightTrendPoint[];
  weight_rate_kg_per_week: number | null;
  muscle_trend: WeightTrendPoint[]; // same shape; weight_kg/trend_kg hold muscle mass
  muscle_rate_kg_per_week: number | null;
  target_history: Array<{
    date: string;
    calorie_target: number;
    protein_target_g: number;
    tdee_estimate: number | null;
    basis: TargetBasis;
  }>;
  adherence: {
    days_in_range: number;
    days_logged: number;
    pct: number;
    current_streak: number;
  };
}

export interface LogMealResponse {
  entry: Entry;
  coach_message: CoachMessage | null;
  memory_suggestion: MemoryNote | null;
}

export interface InsightsNutritionDay {
  date: string;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  water_ml: number | null;
  creatine_g: number | null;
}

export interface InsightsWhoopDay {
  date: string;
  recovery_pct: number | null;
  hrv_ms: number | null;
  resting_hr: number | null;
  day_strain: number | null;
  energy_burned: number | null;
}

export interface InsightsWorkout {
  date: string;
  activity: string;
  strain: number | null;
  energy_burned: number | null;
  duration_min: number | null;
}

/** A hand-logged tape measurement (cm). */
export interface BodyMeasurement {
  id: string;
  measured_at: string;
  date: string;
  waist_cm: number | null;
}

/** An exercise name as logged, for the name clean-up tool. */
export interface LoggedExercise {
  norm_name: string;
  name: string;
  catalog_id: string | null;
  sessions: number;
  sets: number;
  first_done: string;
  last_done: string;
  equipment: string | null;
  muscle: string | null;
  top_weight_kg: number | null; // heaviest working set
}

/** Two logged names that look like the same exercise (shared/exerciseDupes.ts). */
export interface DuplicatePair {
  a: string; // norm_name
  b: string;
  confidence: "same" | "check";
  reason: string;
}

/** AI-proposed merge/rename: every `members` norm_name becomes `to_name`. */
export interface ExerciseCleanupSuggestion {
  members: string[];
  to_name: string;
  catalog_id: string | null;
  reason: string;
}

export interface ExerciseRename {
  id: string;
  created_at: string;
  from: string[];
  to_name: string;
  undone_at: string | null;
}

/** Strongest set (estimated 1RM, kg) of one exercise on one day. */
export interface StrengthPoint {
  norm_name: string;
  date: string;
  e1rm_kg: number;
  /** Same, counting reps in reserve from RPE (6–10); null when the top set has no RPE. */
  e1rm_rpe_kg: number | null;
  /** Primary muscle from the catalog; null when unknown. */
  muscle: string | null;
}

/** GET …/muscle-progress — what the per-muscle progress card is built from. */
export interface MuscleProgressResponse {
  points: StrengthPoint[];
  sets: Array<{ date: string; muscle: string; sets: number }>; // working sets per day
}

export type BodySegmentKey = "trunk" | "left_arm" | "right_arm" | "left_leg" | "right_leg";

/** Fat and muscle per body part; only from scales with hand electrodes, synced through the API. */
export type BodySegments = Record<BodySegmentKey, { fat_kg: number | null; muscle_kg: number | null }>;

export interface InsightsBodyDay {
  date: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  bmi: number | null;
  muscle_mass_kg: number | null;
  lean_mass_kg: number | null;
  fat_mass_kg: number | null;
  bone_mass_kg: number | null;
  body_water_pct: number | null;
  protein_pct: number | null;
  visceral_fat: number | null;
  metabolic_age: number | null;
  skeletal_muscle_pct: number | null;
  subcutaneous_fat_pct: number | null;
  segments: BodySegments | null;
}

export interface InsightsResponse {
  range_days: number;
  nutrition: InsightsNutritionDay[];
  whoop_days: InsightsWhoopDay[];
  workouts: InsightsWorkout[];
  body: InsightsBodyDay[]; // latest Wyze reading per tracking day, in range
  body_latest: InsightsBodyDay | null; // newest Wyze reading overall
}

export interface WyzeImportResult {
  new: number;
  existing: number;
  superseded: number; // Health Connect weigh-ins removed as duplicates
  latest: { measured_at: string; weight_kg: number | null; body_fat_pct: number | null } | null;
}

/** One Whoop workout in the cardio summary. */
export interface CardioSession {
  date: string; // tracking date
  started_at: string; // ISO
  ended_at: string; // ISO
  activity: string;
  kind: "cardio" | "lifting" | "other";
  minutes: number;
  strain: number | null;
  hard_minutes: number; // heart-rate zones 4–5
  kcal: number | null;
  hard: boolean; // strain >= 12 or 10+ min in zones 4–5 (cardio only)
}

export interface CardioWeek {
  week_start: string; // Monday, tracking date
  cardio_minutes: number;
  cardio_sessions: number;
  hard_minutes: number;
  avg_strain: number | null; // cardio sessions
  other_minutes: number; // chores, yoga, unnamed activity
  lifting_sessions: number;
  lifting_avg_strain: number | null;
}

/** GET /api/whoop/cardio */
export interface CardioSummary {
  today: string;
  weeks: CardioWeek[]; // oldest first; the last is the current week
  recent: CardioSession[]; // newest first, cardio only
  last_hard: CardioSession | null; // most recent hard cardio session in the last 48 h
  has_data: boolean;
}

/** GET /api/whoop/status */
export interface WhoopStatus {
  configured: boolean; // the WHOOP_* secrets are set
  connected: boolean;
  connected_at: string | null;
  last_sync_at: string | null;
  last_sync_error: string | null;
  latest_workout_date: string | null;
  latest_cycle_date: string | null;
}

/** GET /api/wyze/status */
export interface WyzeStatus {
  configured: boolean; // WYZE_TOKEN_KEY is set
  connected: boolean;
  needs_login: boolean; // connected once, but Wyze no longer accepts the saved login
  last_sync_at: string | null;
  last_sync_error: string | null;
  latest_reading_at: string | null; // from either the sync or an export
}

/** Carried by the browser between the password step and the 2FA step; nothing is stored. */
export interface WyzeCodeTicket {
  mfa_type: "TotpVerificationCode" | "PrimaryPhone";
  verification_id: string;
  user_id: string;
  phone_id: string;
}

/** POST /api/wyze/connect and /connect/code */
export type WyzeConnectResult = { status: "connected" } | { status: "code"; ticket: WyzeCodeTicket };

export interface WhoopImportResult {
  files: Record<
    "cycles" | "sleeps" | "workouts" | "journal",
    { new: number; existing: number }
  >;
  skipped: number; // in-progress / template rows not imported
  energy_days: number; // days whose calories-burned was set from Whoop
  warnings: string[];
}

export interface BarcodeLookup {
  found: boolean;
  code: string;
  name: string;
  brand: string | null;
  serving_g: number | null; // grams (ml treated as g); null if OFF has no serving size
  serving_label: string | null; // e.g. "30 g", "1 cup (240 ml)"
  per_100g: Macros;
  per_serving: Macros | null;
  image_url: string | null;
}

// ---- gym ------------------------------------------------------------

export type GymReportType = "sessions" | "sets" | "exercise_summary" | "personal_records";
export type WorkoutStatus = "active" | "finished" | "abandoned";

export interface Gym {
  id: string;
  name: string;
  location: string | null;
  archived: boolean;
  created_at: string;
}

export interface ExerciseCatalogRef {
  id: string;
  canonical_name: string;
  primary_muscle: string | null;
  equipment: string | null;
}

export interface ExerciseCatalogEntry extends ExerciseCatalogRef {
  aliases: string[];
  category: string | null;
  howto_query: string | null; // search text for the how-to link; falls back to canonical_name
  alternatives: ExerciseCatalogRef[];
  is_seed: boolean;
  description: string | null; // AI-filled on first log
  secondary_muscles: string[];
}

/** A row in the exercise search box. `catalog_id` null = AI-only / free-text. */
export interface ExerciseSuggestion {
  catalog_id: string | null;
  canonical_name: string;
  primary_muscle: string | null;
  equipment: string | null;
  from_ai: boolean;
  alternatives?: string[]; // AI-only rows: substitute exercise names, used on canonicalise
  description?: string | null; // AI-only rows: one-line how-to, saved on canonicalise
}

/** One row of GET /api/exercises/catalog, searched in the browser. */
export interface ExerciseCatalogItem {
  id: string;
  name: string;
  norm: string; // normalizeExerciseName(name)
  aliases: string[]; // already normalized
  muscle: string | null;
  equipment: string | null;
  seed: boolean;
  last_done: string | null; // tracking_date
  /** AI sub-group/movement tags, used only where the name rules find nothing. */
  ai_tags: { targets: string[]; movement: string | null } | null;
}

export interface ExerciseSuggestResponse {
  suggestions: ExerciseSuggestion[];
  source: "catalog" | "ai" | "mixed";
}

export interface ExercisePerformedSet {
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  rpe: number | null;
  is_warmup: boolean;
}

/** What the user did with this exercise in their most recent prior finished session. */
export interface LastExercisePerformance {
  session_id: string;
  tracking_date: string;
  sets: ExercisePerformedSet[];
  best_set: ExercisePerformedSet | null;
  est_1rm: number | null; // kg, Epley, from best_set
}

export interface WorkoutSet extends ExercisePerformedSet {
  id: string;
  workout_exercise_id: string;
  created_at: string;
  updated_at: string;
}

/** An interchangeable exercise the user can swap to. `catalog_id` null = free text. */
export interface ExerciseAlternative {
  name: string;
  catalog_id: string | null;
  primary_muscle: string | null;
  equipment: string | null;
  source: "plan" | "catalog";
}

export interface WorkoutExercise {
  id: string;
  session_id: string;
  catalog_id: string | null;
  name: string;
  norm_name: string;
  position: number;
  target_sets: number | null;
  target_reps: string | null;
  notes: string | null;
  sets: WorkoutSet[];
  last: LastExercisePerformance | null;
  howto_query: string | null;
  alternatives: ExerciseAlternative[]; // this slot's plan alternatives + catalog similars
  // From the catalog row; null/[] until AI enrichment has run for it.
  description: string | null;
  primary_muscle: string | null;
  secondary_muscles: string[];
  /** Seeded from a muscle slot: its label and criteria. Null for ordinary exercises. */
  slot: (SlotCriteria & { label: string }) | null;
  /** True until an exercise has been chosen for the slot; no sets until then. */
  slot_pending: boolean;
  /** What was picked for this same baseline slot in the most recent finished workout. */
  slot_last: { name: string; catalog_id: string | null; tracking_date: string } | null;
  /** The weight felt off on this machine, so its numbers don't compare with other machines. */
  weight_off: boolean;
  /** Which machine, when the weight feels off; each name keeps its own "last time". */
  machine: string | null;
  /** Machine names used before for this exercise, most recent first. */
  machines: string[];
}

export interface WorkoutSession {
  id: string;
  started_at: string;
  ended_at: string | null;
  tracking_date: string;
  status: WorkoutStatus;
  gym_id: string | null;
  gym_name: string | null;
  template_id: string | null;
  /** Baseline it was started from, as named that day; null = started from scratch. */
  template_name: string | null;
  /** Units this workout is logged in; null = the Settings units. */
  units: "imperial" | "metric" | null;
  title: string | null;
  notes: string | null;
}

export interface WorkoutSessionDetail extends WorkoutSession {
  exercises: WorkoutExercise[];
}

/** A source of quick-pick exercises in the add-exercise sheet. */
export interface ExercisePickGroup {
  kind: "template" | "session";
  id: string;
  label: string;
  tracking_date: string | null; // sessions only
  exercises: ExerciseSuggestion[];
}

export interface ExercisePickGroupsResponse {
  groups: ExercisePickGroup[];
}

export interface WorkoutSessionSummary extends WorkoutSession {
  exercise_count: number;
  set_count: number;
  total_volume_kg: number;
  avg_rpe: number | null;
}

export interface WorkoutTemplateItem {
  id: string;
  template_id: string;
  catalog_id: string | null;
  name: string;
  norm_name: string;
  position: number;
  target_sets: number | null;
  target_reps: string | null;
  target_rpe: number | null;
  notes: string | null;
  group_key: string | null; // items sharing a key are one slot; lowest position = primary
  /** Set on a muscle slot's primary row (its name is the slot label). Null = exercise slot. */
  slot: SlotCriteria | null;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description: string | null;
  position: number;
  archived: boolean;
  use_count: number;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
  items: WorkoutTemplateItem[];
}

export interface ExerciseProgressRow {
  norm_name: string;
  canonical_name: string;
  catalog_id: string | null;
  last_done: string | null;
  sessions: number;
  top_weight_kg: number | null;
  top_est_1rm: number | null;
  total_volume_kg: number;
}

export interface MuscleBalanceCount {
  exercises: number;
  sets: number; // working sets (warm-ups excluded)
}

export interface MuscleBalanceResponse {
  days: number;
  muscles: Array<MuscleBalanceCount & { muscle: string }>;
  cardio: MuscleBalanceCount;
  unclassified: MuscleBalanceCount;
}

export interface ExerciseProgressPoint {
  date: string;
  top_weight_kg: number | null;
  top_est_1rm: number | null;
  volume_kg: number;
  avg_rpe: number | null;
}

// ---- gym share link --------------------------------------------------

export interface ShareLink {
  token: string;
  created_at: string;
  last_viewed_at: string | null;
  view_count: number;
}

/** GET /api/share/:token/workouts — deliberately a subset: no notes, gym or timestamps. */
export interface SharedWorkoutSummary {
  id: string;
  tracking_date: string;
  title: string | null;
  template_name: string | null;
  exercise_count: number;
  set_count: number;
}

export interface SharedWorkoutDetail {
  id: string;
  tracking_date: string;
  title: string | null;
  template_name: string | null;
  exercises: Array<{
    id: string;
    name: string;
    weight_off: boolean;
    sets: Array<ExercisePerformedSet & { id: string }>;
  }>;
}

// ---- AI set coach ----------------------------------------------------

/** POST /api/workouts/:id/exercises/:exId/coach */
export interface SetCoachResponse {
  action: "up" | "hold" | "down" | "done";
  weight_kg: number | null;
  reps: string | null;
  message: string;
  from_ai: boolean; // false = the rule-based read (AI off or didn't answer)
}
