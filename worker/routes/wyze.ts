import { Hono } from "hono";
import type { AppContext } from "../env";
import type { WyzeCodeTicket, WyzeStatus } from "../../shared/types";
import {
  claimWyzeTouch,
  disconnectWyze,
  finishLogin,
  readWyzeAuth,
  startLogin,
  syncWyze,
  WyzeAuthError,
  wyzeConfigured,
  type WyzeCredentials,
} from "../wyzeApi";

/** Behind Cloudflare Access (mounted under /api/wyze). Passwords pass through and are never stored or logged. */
export const wyze = new Hono<AppContext>();

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const fail = (e: unknown) =>
  ({ body: { error: (e as Error).message }, status: e instanceof WyzeAuthError ? 400 : 502 }) as const;

wyze.get("/status", async (c) => {
  const configured = wyzeConfigured(c.env);
  const auth = configured ? await readWyzeAuth(c.env) : null;
  const latest = await c.env.DB.prepare(
    "SELECT MAX(measured_at) m FROM weights WHERE source = 'wyze_scale'",
  ).first<{ m: string | null }>();
  const body: WyzeStatus = {
    configured,
    connected: Boolean(auth),
    needs_login: Boolean(auth && !auth.refresh_token_enc),
    last_sync_at: auth?.last_sync_at ?? null,
    last_sync_error: auth?.last_sync_error ?? null,
    latest_reading_at: latest?.m ?? null,
  };
  return c.json(body);
});

wyze.use("*", async (c, next) => {
  if (!wyzeConfigured(c.env) && !c.req.path.endsWith("/touch")) {
    return c.json({ error: "WYZE_TOKEN_KEY is not set" }, 400);
  }
  return next();
});

wyze.post("/connect", async (c) => {
  const b = await c.req.json<Partial<WyzeCredentials>>().catch(() => ({}) as Partial<WyzeCredentials>);
  const creds: WyzeCredentials = {
    email: text(b.email),
    password: typeof b.password === "string" ? b.password : "",
    key_id: text(b.key_id),
    api_key: text(b.api_key),
  };
  if (!creds.email || !creds.password || !creds.key_id || !creds.api_key) {
    return c.json({ error: "Fill in all four fields" }, 400);
  }
  try {
    const r = await startLogin(c.env, creds);
    if (r.status === "connected") {
      c.executionCtx.waitUntil(syncWyze(c.env).catch((e) => console.error("wyze sync", e)));
    }
    return c.json(r);
  } catch (e) {
    const f = fail(e);
    return c.json(f.body, f.status);
  }
});

wyze.post("/connect/code", async (c) => {
  const b = await c.req
    .json<{ email?: string; password?: string; code?: string; ticket?: WyzeCodeTicket }>()
    .catch(() => null);
  const code = text(b?.code);
  if (!b?.email || !b.password || !b.ticket?.verification_id || !code) {
    return c.json({ error: "Enter the code from Wyze" }, 400);
  }
  try {
    await finishLogin(c.env, { email: text(b.email), password: b.password }, b.ticket, code);
  } catch (e) {
    const f = fail(e);
    return c.json(f.body, f.status);
  }
  c.executionCtx.waitUntil(syncWyze(c.env).catch((e) => console.error("wyze sync", e)));
  return c.json({ status: "connected" });
});

// Called when the app opens or returns to the foreground, like /api/whoop/touch.
wyze.post("/touch", async (c) => {
  const started = await claimWyzeTouch(c.env).catch(() => false);
  if (started) c.executionCtx.waitUntil(syncWyze(c.env).catch((e) => console.error("wyze touch sync", e)));
  return c.json({ started });
});

wyze.post("/sync", async (c) => {
  try {
    return c.json(await syncWyze(c.env));
  } catch (e) {
    const f = fail(e);
    return c.json(f.body, f.status);
  }
});

wyze.post("/disconnect", async (c) => {
  await disconnectWyze(c.env);
  return c.json({ ok: true });
});
