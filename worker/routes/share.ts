import { Hono } from "hono";
import type { AppContext, Env } from "../env";
import type { ShareLink, SharedWorkoutDetail, SharedWorkoutSummary } from "../../shared/types";
import { cardioSummary, cardioWeeks } from "../cardio";
import { getSettings, nowIso } from "../db";
import { sessionSummaries } from "../gym";
import {
  getKeyLifts,
  muscleBalance,
  muscleProgress,
  rangeDays,
  relativeBody,
  strengthPoints,
  windowStart,
} from "../gymStats";

/**
 * Public, read-only view of the gym log for whoever holds the link (a trainer). No login:
 * the random token is the credential, so every route here checks it first and returns only
 * what the share page shows. Needs an Access Bypass rule (README "Sharing with a trainer").
 */
export const share = new Hono<AppContext>();

share.use("/:token/*", async (c, next) => {
  const token = c.req.param("token") ?? "";
  const row =
    token.length >= 32
      ? await c.env.DB.prepare("SELECT token FROM share_links WHERE token = ? AND revoked_at IS NULL")
          .bind(token)
          .first()
      : null;
  if (!row) return c.json({ error: "This link isn't active any more." }, 404);
  await next();
  c.header("Cache-Control", "private, no-store");
  c.header("X-Robots-Tag", "noindex, nofollow");
});

// GET /api/share/:token — page setup; also counts the visit.
share.get("/:token", async (c) => {
  const s = await getSettings(c.env);
  c.executionCtx.waitUntil(
    c.env.DB.prepare(
      "UPDATE share_links SET last_viewed_at = ?, view_count = view_count + 1 WHERE token = ?",
    )
      .bind(nowIso(), c.req.param("token"))
      .run(),
  );
  return c.json({ units: s.units });
});

share.get("/:token/workouts", async (c) => {
  const limit = Number(c.req.query("limit")) || 30;
  const rows = await sessionSummaries(c.env, { limit });
  const sessions: SharedWorkoutSummary[] = rows.map((r) => ({
    id: r.id,
    tracking_date: r.tracking_date,
    title: r.title,
    template_name: r.template_name,
    exercise_count: r.exercise_count,
    set_count: r.set_count,
  }));
  return c.json({ sessions });
});

share.get("/:token/workouts/:id", async (c) => {
  const id = c.req.param("id");
  const [sess, exs, sets] = await Promise.all([
    c.env.DB.prepare(
      "SELECT id, tracking_date, title, template_name FROM workout_sessions WHERE id = ? AND status = 'finished'",
    )
      .bind(id)
      .first<{ id: string; tracking_date: string; title: string | null; template_name: string | null }>(),
    c.env.DB.prepare(
      "SELECT id, name, weight_off FROM workout_exercises WHERE session_id = ? ORDER BY position, created_at",
    )
      .bind(id)
      .all<{ id: string; name: string; weight_off: number }>(),
    c.env.DB.prepare(
      `SELECT id, workout_exercise_id, set_number, weight_kg, reps, rpe, is_warmup
         FROM workout_sets WHERE session_id = ? ORDER BY set_number`,
    )
      .bind(id)
      .all<{
        id: string;
        workout_exercise_id: string;
        set_number: number;
        weight_kg: number | null;
        reps: number | null;
        rpe: number | null;
        is_warmup: number;
      }>(),
  ]);
  if (!sess) return c.json({ error: "not found" }, 404);
  const detail: SharedWorkoutDetail = {
    ...sess,
    exercises: exs.results.map((e) => ({
      id: e.id,
      name: e.name,
      weight_off: e.weight_off === 1,
      sets: sets.results
        .filter((x) => x.workout_exercise_id === e.id)
        .map(({ workout_exercise_id: _, is_warmup, ...x }) => ({ ...x, is_warmup: is_warmup === 1 })),
    })),
  };
  return c.json(detail);
});

// The four below mirror /api/workouts/* so the Progress cards work on either.
share.get("/:token/strength", async (c) => {
  const start = await windowStart(c.env, rangeDays(c.req.query("range")));
  return c.json({ points: await strengthPoints(c.env, start) });
});
share.get("/:token/muscle-progress", async (c) => {
  const start = await windowStart(c.env, rangeDays(c.req.query("range")));
  return c.json(await muscleProgress(c.env, start));
});
share.get("/:token/muscle-balance", async (c) => {
  const days = Math.min(730, Math.max(7, Number(c.req.query("days")) || 30));
  return c.json(await muscleBalance(c.env, days));
});
share.get("/:token/key-lifts", async (c) => c.json({ lifts: await getKeyLifts(c.env) }));

share.get("/:token/body", async (c) => {
  const start = await windowStart(c.env, rangeDays(c.req.query("range")));
  return c.json({ body: await relativeBody(c.env, start) });
});

// Weekly cardio. Calories and clock times aren't shown on the page, so they're left out.
share.get("/:token/cardio", async (c) => {
  const d = await cardioSummary(c.env, cardioWeeks(c.req.query("weeks")));
  return c.json({
    ...d,
    last_hard: null,
    recent: d.recent.map((s) => ({ ...s, kcal: null, started_at: "", ended_at: "" })),
  });
});

/** Owner side (behind Access): see, create or turn off the link. One active link at a time. */
export const shareLink = new Hono<AppContext>();

const activeLink = (env: Env) =>
  env.DB.prepare(
    `SELECT token, created_at, last_viewed_at, view_count FROM share_links
      WHERE revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`,
  ).first<ShareLink>();

const revokeAll = (env: Env) =>
  env.DB.prepare("UPDATE share_links SET revoked_at = ? WHERE revoked_at IS NULL").bind(nowIso());

shareLink.get("/", async (c) => c.json({ link: await activeLink(c.env) }));

// POST — a new link; any earlier one stops working.
shareLink.post("/", async (c) => {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  await c.env.DB.batch([
    revokeAll(c.env),
    c.env.DB.prepare("INSERT INTO share_links (token, created_at) VALUES (?, ?)").bind(token, nowIso()),
  ]);
  return c.json({ link: await activeLink(c.env) });
});

shareLink.delete("/", async (c) => {
  await revokeAll(c.env).run();
  return c.json({ link: null });
});
