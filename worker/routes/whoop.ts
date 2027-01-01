import { Hono } from "hono";
import type { AppContext } from "../env";
import type { WhoopStatus } from "../../shared/types";
import { nowIso } from "../db";
import { cardioSummary, cardioWeeks } from "../cardio";
import {
  authorizeUrl,
  claimTouchSync,
  completeConnect,
  disconnect,
  handleWebhook,
  readAuth,
  syncSinceLatest,
  verifyWebhook,
  whoopConfigured,
  type WhoopWebhook,
} from "../whoopApi";

/** Behind Cloudflare Access (mounted under /api/whoop). */
export const whoop = new Hono<AppContext>();

const redirectUri = (url: string) => `${new URL(url).origin}/api/whoop/callback`;
const STATE_TTL_MS = 15 * 60_000;

whoop.get("/status", async (c) => {
  const configured = whoopConfigured(c.env);
  const auth = configured ? await readAuth(c.env).catch(() => null) : null;
  const latest = await c.env.DB.prepare(
    `SELECT MAX(CASE WHEN file = 'workouts' THEN tracking_date END) w,
            MAX(CASE WHEN file = 'cycles' THEN tracking_date END) cy
       FROM whoop_data`,
  ).first<{ w: string | null; cy: string | null }>();
  const body: WhoopStatus = {
    configured,
    connected: Boolean(auth),
    connected_at: auth?.connected_at ?? null,
    last_sync_at: auth?.last_sync_at ?? null,
    last_sync_error: auth?.last_sync_error ?? null,
    latest_workout_date: latest?.w ?? null,
    latest_cycle_date: latest?.cy ?? null,
  };
  return c.json(body);
});

// Cardio summary for the Gym tab and Progress, ?weeks=9 (works from CSV imports too, no connection needed).
whoop.get("/cardio", async (c) => c.json(await cardioSummary(c.env, cardioWeeks(c.req.query("weeks")))));

// Browser navigation: send the user to Whoop's sign-in.
whoop.get("/connect", async (c) => {
  if (!whoopConfigured(c.env)) return c.json({ error: "Whoop API keys are not set" }, 400);
  const state = crypto.randomUUID().replace(/-/g, "");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM whoop_oauth_state WHERE created_at < ?").bind(
      new Date(Date.now() - STATE_TTL_MS).toISOString(),
    ),
    c.env.DB.prepare("INSERT INTO whoop_oauth_state (state, created_at) VALUES (?, ?)").bind(
      state,
      nowIso(),
    ),
  ]);
  return c.redirect(authorizeUrl(c.env, redirectUri(c.req.url), state));
});

// Whoop sends the browser back here with ?code&state (or ?error).
whoop.get("/callback", async (c) => {
  const back = (result: string) => c.redirect(`/settings?whoop=${encodeURIComponent(result)}`);
  const { code, state, error } = c.req.query();
  if (error) return back(`denied:${error}`);
  if (!code || !state) return back("error:missing code");
  const used = await c.env.DB.prepare(
    "DELETE FROM whoop_oauth_state WHERE state = ? AND created_at >= ? RETURNING state",
  )
    .bind(state, new Date(Date.now() - STATE_TTL_MS).toISOString())
    .first<{ state: string }>();
  if (!used) return back("error:expired, try again");
  try {
    await completeConnect(c.env, code, redirectUri(c.req.url));
  } catch (e) {
    console.error("whoop connect failed", e);
    return back(`error:${(e as Error).message.slice(0, 120)}`);
  }
  // Fill in everything since the last CSV/API row in the background.
  c.executionCtx.waitUntil(syncSinceLatest(c.env).catch((e) => console.error("whoop sync", e)));
  return back("connected");
});

// The app calls this when it opens or comes back to the foreground. Whoop
// webhooks can't get past the zone's Bot Fight Mode, so this (plus the nightly
// cron) is what keeps the data current.
whoop.post("/touch", async (c) => {
  const started = await claimTouchSync(c.env).catch(() => false);
  if (started) {
    c.executionCtx.waitUntil(syncSinceLatest(c.env).catch((e) => console.error("whoop touch sync", e)));
  }
  return c.json({ started });
});

whoop.post("/sync", async (c) => {
  if (!whoopConfigured(c.env) || !(await readAuth(c.env))) {
    return c.json({ error: "Whoop is not connected" }, 400);
  }
  try {
    return c.json(await syncSinceLatest(c.env));
  } catch (e) {
    return c.json({ error: (e as Error).message }, 502);
  }
});

whoop.post("/disconnect", async (c) => {
  await disconnect(c.env);
  return c.json({ ok: true });
});

/**
 * Webhook from Whoop: no Access login (needs a Cloudflare Access Bypass rule for
 * this path). Authenticated by the X-WHOOP-Signature HMAC instead. Replies at
 * once and fetches the record in the background, as Whoop asks.
 */
export const whoopWebhook = new Hono<AppContext>();

whoopWebhook.post("/", async (c) => {
  if (!whoopConfigured(c.env)) return c.json({ error: "not configured" }, 404);
  const raw = await c.req.text();
  const ok = await verifyWebhook(
    c.env,
    raw,
    c.req.header("X-WHOOP-Signature"),
    c.req.header("X-WHOOP-Signature-Timestamp"),
  );
  if (!ok) return c.json({ error: "bad signature" }, 401);
  let ev: WhoopWebhook;
  try {
    ev = JSON.parse(raw) as WhoopWebhook;
  } catch {
    return c.json({ error: "bad json" }, 400);
  }
  c.executionCtx.waitUntil(
    handleWebhook(c.env, ev).catch((e) => console.error("whoop webhook", ev.type, e)),
  );
  return c.body(null, 204);
});
