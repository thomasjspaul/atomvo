export const LIFT_GOALS = ["strength", "muscle", "endurance", "general"] as const;
export type LiftGoal = (typeof LIFT_GOALS)[number];

interface LiftGoalInfo {
  label: string;
  /** Rep range for exercises without a target of their own. */
  reps: string;
  rest: string;
  /** Shown in Settings. */
  hint: string;
  /** What the AI coach is told. */
  coach: string;
}

export const LIFT_GOAL_INFO: Record<LiftGoal, LiftGoalInfo> = {
  strength: {
    label: "Get stronger",
    reps: "3-6",
    rest: "3–5 minutes",
    hint: "Heavier weights, 3–6 reps, 3–5 minutes of rest.",
    coach:
      "maximal strength. Favour heavier loads for low reps (about 3-6 on compound lifts, a few more on small isolation lifts), 3-5 minutes of rest, and clean reps that stop around RPE 8-9 rather than grinding to failure",
  },
  muscle: {
    label: "Build muscle",
    reps: "8-12",
    rest: "2–3 minutes",
    hint: "Moderate weights, 8–12 reps close to failure, 2–3 minutes of rest.",
    coach:
      "building muscle (hypertrophy). Favour hard sets of about 8-12 reps at RPE 8-9, controlled lowering, full range of motion and 2-3 minutes of rest",
  },
  endurance: {
    label: "Muscular endurance",
    reps: "15-20",
    rest: "about 1 minute",
    hint: "Lighter weights, 15–20 reps, about a minute of rest.",
    coach:
      "muscular endurance. Favour lighter loads for about 15-20 reps and about 1 minute of rest; prefer adding reps before adding weight",
  },
  general: {
    label: "General fitness",
    reps: "8-15",
    rest: "1–2 minutes",
    hint: "Comfortable weights, 8–15 reps with a few left, 1–2 minutes of rest.",
    coach:
      "general fitness and health. Favour comfortable, well-controlled sets of about 8-15 reps at RPE 7-8 and slow, steady progress; no need to push near failure",
  },
};

/** The exercise's own rep target, else the training goal's range, else null. */
export const repsFor = (target: string | null, goal: LiftGoal | null): string | null =>
  target ?? (goal ? LIFT_GOAL_INFO[goal].reps : null);
