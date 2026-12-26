// Whoop developer API (v2): OAuth tokens, data sync and webhook verification.
//
// API records are written into whoop_data shaped like the CSV export rows (same
// column names and units), so every existing reader — insights, calories burned —
// works unchanged, and a later CSV import of the same day updates the same rows.
// Docs: https://developer.whoop.com/docs/developing/oauth, .../webhooks, /api
import type { Env } from "./env";
import { effectiveTimezone, getSettings, nowIso, rolloverHour } from "./db";
import { trackingDate } from "./time";

const AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API_BASE = "https://api.prod.whoop.com/developer";
export const WHOOP_SCOPES = "offline read:workout read:recovery read:cycles read:sleep read:profile";

const REFRESH_MARGIN_MS = 5 * 60_000;
const LOCK_MS = 30_000;
const DAY_MS = 86_400_000;
const MAX_BACKFILL_DAYS = 400;
const KJ_PER_KCAL = 4.184;

export const whoopConfigured = (env: Env) =>
  Boolean(env.WHOOP_CLIENT_ID && env.WHOOP_CLIENT_SECRET && env.WHOOP_TOKEN_KEY);

// ---- token encryption (AES-GCM, key derived from the WHOOP_TOKEN_KEY secret) ----

async function aesKey(env: Env): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.WHOOP_TOKEN_KEY!));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

async function encrypt(env: Env, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(env), new TextEncoder().encode(plain)),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64(out);
}

async function decrypt(env: Env, enc: string): Promise<string> {
  const all = unb64(enc);
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: all.slice(0, 12) },
    await aesKey(env),
    all.slice(12),
  );
  return new TextDecoder().decode(pt);
}

// ---- OAuth ----

export function authorizeUrl(env: Env, redirectUri: string, state: string): string {
  const u = new URL(AUTH_URL);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", env.WHOOP_CLIENT_ID!);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("scope", WHOOP_SCOPES);
  u.searchParams.set("state", state);
  return u.toString();
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
}

export class WhoopAuthError extends Error {}

/**
 * POST to the token endpoint. Standard OAuth is form-encoded with the client
 * credentials in the body; Whoop's docs don't state the encoding, so a 400/401
 * is retried once with HTTP Basic client auth.
 */
async function tokenRequest(env: Env, params: Record<string, string>): Promise<TokenResponse> {
  const body = new URLSearchParams({
    ...params,
    client_id: env.WHOOP_CLIENT_ID!,
    client_secret: env.WHOOP_CLIENT_SECRET!,
  });
  let res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  });
  if (res.status === 400 || res.status === 401) {
    const first = await res.text();
    const basic = btoa(`${env.WHOOP_CLIENT_ID}:${env.WHOOP_CLIENT_SECRET}`);
    res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        Authorization: `Basic ${basic}`,
      },
      body: new URLSearchParams(params),
    });
    if (!res.ok) {
      const second = await res.text();
      throw new WhoopAuthError(
        `Whoop token request failed (HTTP ${res.status}): ${second.slice(0, 200) || first.slice(0, 200)}`,
      );
    }
  } else if (!res.ok) {
    throw new Error(`Whoop token request failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as TokenResponse;
  if (!data.access_token) throw new WhoopAuthError("Whoop returned no access token");
  return data;
}

interface AuthRow {
  access_token_enc: string;
  refresh_token_enc: string | null;
  expires_at: string;
  scope: string | null;
  whoop_user_id: number | null;
  connected_at: string;
  last_sync_at: string | null;
  last_sync_error: string | null;
  refresh_lock_until: string | null;
}

export const readAuth = (env: Env) =>
  env.DB.prepare("SELECT * FROM whoop_auth WHERE id = 1").first<AuthRow>();

async function saveTokens(env: Env, t: TokenResponse, previousRefreshEnc: string | null) {
  const expiresAt = new Date(Date.now() + (t.expires_in ?? 3600) * 1000).toISOString();
  const refreshEnc = t.refresh_token ? await encrypt(env, t.refresh_token) : previousRefreshEnc;
  await env.DB.prepare(
    `UPDATE whoop_auth SET access_token_enc = ?, refresh_token_enc = ?, expires_at = ?,
       scope = COALESCE(?, scope), refresh_lock_until = NULL WHERE id = 1`,
  )
    .bind(await encrypt(env, t.access_token), refreshEnc, expiresAt, t.scope ?? null)
    .run();
}

/** Exchange the authorization code; create (or replace) the connection row. */
export async function completeConnect(env: Env, code: string, redirectUri: string): Promise<void> {
  const t = await tokenRequest(env, { grant_type: "authorization_code", code, redirect_uri: redirectUri });
  const expiresAt = new Date(Date.now() + (t.expires_in ?? 3600) * 1000).toISOString();
  await env.DB.prepare(
    `INSERT INTO whoop_auth (id, access_token_enc, refresh_token_enc, expires_at, scope, connected_at)
     VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET access_token_enc = excluded.access_token_enc,
       refresh_token_enc = excluded.refresh_token_enc, expires_at = excluded.expires_at,
       scope = excluded.scope, connected_at = excluded.connected_at,
       last_sync_error = NULL, refresh_lock_until = NULL`,
  )
    .bind(
      await encrypt(env, t.access_token),
      t.refresh_token ? await encrypt(env, t.refresh_token) : null,
      expiresAt,
      t.scope ?? null,
      nowIso(),
    )
    .run();
  // Whoop user id, to check webhooks are for this account.
  const profile = await whoopGet<{ user_id?: number }>(env, "/v2/user/profile/basic").catch(() => null);
  if (profile?.user_id != null) {
    await env.DB.prepare("UPDATE whoop_auth SET whoop_user_id = ? WHERE id = 1")
      .bind(profile.user_id)
      .run();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A valid access token, refreshing when it is within 5 minutes of expiry.
 * Whoop rotates refresh tokens and a second concurrent refresh fails, so only
 * the request that wins the D1 lock refreshes; others wait and re-read.
 */
async function accessToken(env: Env, force = false): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await readAuth(env);
    if (!row) throw new WhoopAuthError("Whoop is not connected");
    const fresh = Date.parse(row.expires_at) - Date.now() > REFRESH_MARGIN_MS;
    if (fresh && !force) return decrypt(env, row.access_token_enc);
    if (!row.refresh_token_enc) throw new WhoopAuthError("No refresh token: reconnect Whoop");

    const now = nowIso();
    const lock = await env.DB.prepare(
      `UPDATE whoop_auth SET refresh_lock_until = ?
        WHERE id = 1 AND (refresh_lock_until IS NULL OR refresh_lock_until < ?)`,
    )
      .bind(new Date(Date.now() + LOCK_MS).toISOString(), now)
      .run();
    if (lock.meta.changes === 1) {
      try {
        const t = await tokenRequest(env, {
          grant_type: "refresh_token",
          refresh_token: await decrypt(env, row.refresh_token_enc),
          scope: "offline",
        });
        await saveTokens(env, t, row.refresh_token_enc);
        return t.access_token;
      } catch (e) {
        await env.DB.prepare(
          "UPDATE whoop_auth SET refresh_lock_until = NULL, last_sync_error = ? WHERE id = 1",
        )
          .bind(`Token refresh failed, reconnect Whoop in Settings. ${(e as Error).message}`.slice(0, 500))
          .run();
        throw e;
      }
    }
    force = false; // someone else is refreshing; their new token counts
    await sleep(1500);
  }
  throw new Error("Timed out waiting for a Whoop token refresh");
}

/** GET a Whoop API path; one retry after a forced refresh (401) or a short wait (429). */
export async function whoopGet<T>(
  env: Env,
  path: string,
  params: Record<string, string> = {},
): Promise<T> {
  const u = new URL(API_BASE + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  let token = await accessToken(env);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(u, { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) return (await res.json()) as T;
    if (attempt === 0 && res.status === 401) {
      token = await accessToken(env, true);
      continue;
    }
    if (attempt === 0 && res.status === 429) {
      const reset = Number(res.headers.get("X-RateLimit-Reset")) || 5;
      await sleep(Math.min(reset, 15) * 1000);
      continue;
    }
    if (res.status === 404) throw new NotFound(path);
    throw new Error(`Whoop API ${path} failed (HTTP ${res.status})`);
  }
}
class NotFound extends Error {}

async function collect<T>(env: Env, path: string, start: string, end?: string): Promise<T[]> {
  const out: T[] = [];
  let next = "";
  for (let page = 0; page < 200; page++) {
    const params: Record<string, string> = { limit: "25", start };
    if (end) params.end = end;
    if (next) params.nextToken = next;
    const r = await whoopGet<{ records?: T[]; next_token?: string | null }>(env, path, params);
    out.push(...(r.records ?? []));
    next = r.next_token ?? "";
    if (!next) break;
  }
  return out;
}

/** Revoke on Whoop's side (best effort) and forget the tokens. */
export async function disconnect(env: Env): Promise<void> {
  const row = await readAuth(env);
  if (row) {
    try {
      const token = await accessToken(env);
      await fetch(`${API_BASE}/v2/user/access`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // already revoked or expired: nothing to undo
    }
  }
  await env.DB.prepare("DELETE FROM whoop_auth WHERE id = 1").run();
}

// ---- webhooks ----

/** X-WHOOP-Signature = base64(HMAC-SHA256(timestamp + raw body, client secret)). */
export async function verifyWebhook(
  env: Env,
  rawBody: string,
  signature: string | undefined,
  timestamp: string | undefined,
): Promise<boolean> {
  if (!signature || !timestamp || !env.WHOOP_CLIENT_SECRET) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60_000) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.WHOOP_CLIENT_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(timestamp + rawBody)),
  );
  const expected = b64(mac);
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

export interface WhoopWebhook {
  user_id?: number;
  id?: string | number;
  type?: string;
  trace_id?: string;
}

export async function handleWebhook(env: Env, ev: WhoopWebhook): Promise<void> {
  const auth = await readAuth(env);
  if (!auth) return;
  if (auth.whoop_user_id != null && ev.user_id != null && ev.user_id !== auth.whoop_user_id) return;
  const ctx = await syncContext(env);
  switch (ev.type) {
    case "workout.updated": {
      const w = await whoopGet<ApiWorkout>(env, `/v2/activity/workout/${ev.id}`).catch((e) => {
        if (e instanceof NotFound) return null;
        throw e;
      });
      if (w) await upsertWorkout(env, ctx, w);
      break;
    }
    case "workout.deleted":
      await env.DB.prepare(
        "DELETE FROM whoop_data WHERE file = 'workouts' AND json_extract(data, '$._whoop.id') = ?",
      )
        .bind(String(ev.id))
        .run();
      break;
    case "recovery.updated":
      // A new recovery means the previous cycle just finished: pull recent cycles.
      await syncCycles(env, ctx, new Date(Date.now() - 3 * DAY_MS).toISOString());
      break;
    default:
      return; // sleep.* etc.: not used yet
  }
  await env.DB.prepare("UPDATE whoop_auth SET last_sync_at = ?, last_sync_error = NULL WHERE id = 1")
    .bind(nowIso())
    .run();
}

// ---- mapping API records to CSV-shaped rows ----

interface ApiWorkout {
  id: string;
  start: string;
  end: string;
  timezone_offset?: string;
  sport_name?: string;
  sport_id?: number;
  score_state?: string;
  score?: {
    strain?: number;
    average_heart_rate?: number;
    max_heart_rate?: number;
    kilojoule?: number;
    percent_recorded?: number;
    distance_meter?: number | null;
    zone_durations?: Record<string, number | undefined>;
  } | null;
}

interface ApiCycle {
  id: number;
  start: string;
  end?: string | null;
  timezone_offset?: string;
  score_state?: string;
  score?: {
    strain?: number;
    kilojoule?: number;
    average_heart_rate?: number;
    max_heart_rate?: number;
  } | null;
}

interface ApiRecovery {
  cycle_id: number;
  sleep_id?: string;
  score_state?: string;
  score?: {
    recovery_score?: number;
    resting_heart_rate?: number;
    hrv_rmssd_milli?: number;
    spo2_percentage?: number | null;
    skin_temp_celsius?: number | null;
  } | null;
}

interface ApiSleep {
  id: string;
  cycle_id?: number;
  start: string;
  end: string;
  timezone_offset?: string;
  nap?: boolean;
  score_state?: string;
  score?: {
    stage_summary?: Record<string, number | undefined>;
    sleep_needed?: Record<string, number | undefined>;
    respiratory_rate?: number;
    sleep_performance_percentage?: number;
    sleep_consistency_percentage?: number;
    sleep_efficiency_percentage?: number;
  } | null;
}

interface SyncCtx {
  appTz: string;
  roll: number;
  now: string;
}

async function syncContext(env: Env): Promise<SyncCtx> {
  const s = await getSettings(env);
  return { appTz: effectiveTimezone(env, s), roll: rolloverHour(env, s), now: nowIso() };
}

/** "-06:00" → minutes. */
function offsetMinutes(off: string | undefined): number {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(off ?? "");
  if (!m) return 0;
  const mins = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === "-" ? -mins : mins;
}

/** UTC ISO + offset → the CSV's local "YYYY-MM-DD HH:MM:SS". */
function localStamp(iso: string, off: string | undefined): string {
  const d = new Date(Date.parse(iso) + offsetMinutes(off) * 60_000);
  return d.toISOString().slice(0, 19).replace("T", " ");
}

const tzLabel = (off: string | undefined) => `UTC${off && /^[+-]\d{2}:\d{2}$/.test(off) ? off : "+00:00"}`;

/** API sport names whose CSV export name differs. */
const SPORT_ALIASES: Record<string, string> = { "hiking-rucking": "Hiking" };

/** "functional-fitness" → "Functional Fitness" (the CSV's style). */
const activityName = (s: string | undefined) =>
  (s && SPORT_ALIASES[s]) ??
  (s ?? "Activity")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

const str = (v: number | null | undefined, digits = 0): string =>
  v == null || !Number.isFinite(v) ? "" : digits ? v.toFixed(digits) : String(Math.round(v));

function midTrackingDate(ctx: SyncCtx, startIso: string, endIso: string | null | undefined): string {
  const s = Date.parse(startIso);
  const e = endIso ? Date.parse(endIso) : s;
  return trackingDate(new Date((s + e) / 2), ctx.appTz, ctx.roll);
}

const UPSERT = `INSERT INTO whoop_data (file, natural_key, occurred_at, tracking_date, data, imported_at, source)
  VALUES (?,?,?,?,?,?, 'api')
  ON CONFLICT (file, natural_key) DO UPDATE SET occurred_at = excluded.occurred_at,
    tracking_date = excluded.tracking_date, data = excluded.data,
    imported_at = excluded.imported_at, source = 'api'`;

/**
 * Upsert one row. A row of the same file starting within 60 s (e.g. from a CSV
 * import whose timestamp differs by a second) is updated in place, not duplicated.
 */
async function upsertRow(
  env: Env,
  ctx: SyncCtx,
  file: "workouts" | "cycles",
  naturalKey: string,
  occurredAt: string,
  td: string,
  data: Record<string, unknown>,
): Promise<void> {
  const t = Date.parse(occurredAt);
  const near = await env.DB.prepare(
    `SELECT natural_key FROM whoop_data WHERE file = ? AND occurred_at BETWEEN ? AND ?
      ORDER BY natural_key = ? DESC LIMIT 1`,
  )
    .bind(file, new Date(t - 60_000).toISOString(), new Date(t + 60_000).toISOString(), naturalKey)
    .first<{ natural_key: string }>();
  await env.DB.prepare(UPSERT)
    .bind(file, near?.natural_key ?? naturalKey, occurredAt, td, JSON.stringify(data), ctx.now)
    .run();
}

async function upsertWorkout(env: Env, ctx: SyncCtx, w: ApiWorkout): Promise<boolean> {
  if (w.score_state !== "SCORED" || !w.score || !w.start || !w.end) return false;
  const sc = w.score;
  const durMs = Math.max(0, Date.parse(w.end) - Date.parse(w.start));
  const z = sc.zone_durations ?? {};
  const pct = (k: string) => (durMs > 0 && z[k] != null ? str((z[k]! / durMs) * 100) : "");
  const data = {
    "Workout start time": localStamp(w.start, w.timezone_offset),
    "Workout end time": localStamp(w.end, w.timezone_offset),
    "Cycle timezone": tzLabel(w.timezone_offset),
    "Duration (min)": str(durMs / 60_000),
    "Activity name": activityName(w.sport_name),
    "Activity Strain": str(sc.strain, 1),
    "Energy burned (cal)": str(sc.kilojoule != null ? sc.kilojoule / KJ_PER_KCAL : null, 1),
    "Max HR (bpm)": str(sc.max_heart_rate),
    "Average HR (bpm)": str(sc.average_heart_rate),
    "HR Zone 1 %": pct("zone_one_milli"),
    "HR Zone 2 %": pct("zone_two_milli"),
    "HR Zone 3 %": pct("zone_three_milli"),
    "HR Zone 4 %": pct("zone_four_milli"),
    "HR Zone 5 %": pct("zone_five_milli"),
    "GPS enabled": sc.distance_meter != null ? "true" : "false",
    _whoop: {
      id: w.id,
      sport_id: w.sport_id ?? null,
      sport_name: w.sport_name ?? null,
      zone_durations_milli: z,
      distance_meter: sc.distance_meter ?? null,
      percent_recorded: sc.percent_recorded ?? null,
    },
  };
  await upsertRow(
    env,
    ctx,
    "workouts",
    data["Workout start time"],
    new Date(Date.parse(w.start)).toISOString(),
    midTrackingDate(ctx, w.start, w.end),
    data,
  );
  return true;
}

/** The night's sleep in the CSV's cycle-row columns (minutes, %). Empty when unscored. */
function sleepColumns(s: ApiSleep | undefined): Record<string, string> {
  if (!s || s.score_state !== "SCORED" || !s.score) return {};
  const st = s.score.stage_summary ?? {};
  const need = s.score.sleep_needed ?? {};
  const min = (ms: number | undefined) => (ms == null ? null : ms / 60_000);
  const asleep =
    (st.total_light_sleep_time_milli ?? 0) +
    (st.total_slow_wave_sleep_time_milli ?? 0) +
    (st.total_rem_sleep_time_milli ?? 0);
  const needMs =
    (need.baseline_milli ?? 0) +
    (need.need_from_sleep_debt_milli ?? 0) +
    (need.need_from_recent_strain_milli ?? 0) +
    (need.need_from_recent_nap_milli ?? 0);
  return {
    "Sleep onset": localStamp(s.start, s.timezone_offset),
    "Wake onset": localStamp(s.end, s.timezone_offset),
    "Sleep performance %": str(s.score.sleep_performance_percentage),
    "Respiratory rate (rpm)": str(s.score.respiratory_rate, 1),
    "Asleep duration (min)": str(min(asleep)),
    "In bed duration (min)": str(min(st.total_in_bed_time_milli)),
    "Light sleep duration (min)": str(min(st.total_light_sleep_time_milli)),
    "Deep (SWS) duration (min)": str(min(st.total_slow_wave_sleep_time_milli)),
    "REM duration (min)": str(min(st.total_rem_sleep_time_milli)),
    "Awake duration (min)": str(min(st.total_awake_time_milli)),
    "Sleep need (min)": str(min(needMs)),
    "Sleep debt (min)": str(min(need.need_from_sleep_debt_milli)),
    "Sleep efficiency %": str(s.score.sleep_efficiency_percentage),
    "Sleep consistency %": str(s.score.sleep_consistency_percentage),
  };
}

async function upsertCycle(
  env: Env,
  ctx: SyncCtx,
  c: ApiCycle,
  rec: ApiRecovery | undefined,
  sleep?: ApiSleep,
): Promise<string | null> {
  // Like the CSV import, only finished cycles: the day's burn isn't final until then.
  if (!c.end || c.score_state !== "SCORED" || !c.score) return null;
  const rs = rec?.score_state === "SCORED" ? rec.score : null;
  const data = {
    "Cycle start time": localStamp(c.start, c.timezone_offset),
    "Cycle end time": localStamp(c.end, c.timezone_offset),
    "Cycle timezone": tzLabel(c.timezone_offset),
    "Recovery score %": str(rs?.recovery_score),
    "Resting heart rate (bpm)": str(rs?.resting_heart_rate),
    "Heart rate variability (ms)": str(rs?.hrv_rmssd_milli),
    "Skin temp (celsius)": str(rs?.skin_temp_celsius, 2),
    "Blood oxygen %": str(rs?.spo2_percentage, 2),
    "Day Strain": str(c.score.strain, 1),
    "Energy burned (cal)": str(c.score.kilojoule != null ? c.score.kilojoule / KJ_PER_KCAL : null),
    "Max HR (bpm)": str(c.score.max_heart_rate),
    "Average HR (bpm)": str(c.score.average_heart_rate),
    ...sleepColumns(sleep),
    _whoop: { cycle_id: c.id, sleep_id: rec?.sleep_id ?? sleep?.id ?? null },
  };
  const td = midTrackingDate(ctx, c.start, c.end);
  await upsertRow(
    env,
    ctx,
    "cycles",
    data["Cycle start time"],
    new Date(Date.parse(c.start)).toISOString(),
    td,
    data,
  );
  return td;
}

/** Recompute daily_energy.total_kcal for these days from every cycle row (CSV rule: sum per day). */
async function refreshEnergy(env: Env, ctx: SyncCtx, dates: Iterable<string>): Promise<void> {
  const stmt = env.DB.prepare(
    `INSERT INTO daily_energy (tracking_date, total_kcal, source, updated_at)
     SELECT tracking_date, ROUND(SUM(CAST(json_extract(data, '$."Energy burned (cal)"') AS REAL))), 'whoop', ?
       FROM whoop_data
      WHERE file = 'cycles' AND tracking_date = ?
        AND CAST(json_extract(data, '$."Energy burned (cal)"') AS REAL) > 0
      GROUP BY tracking_date
     ON CONFLICT (tracking_date) DO UPDATE SET total_kcal = excluded.total_kcal,
       source = 'whoop', updated_at = excluded.updated_at`,
  );
  const ds = [...new Set(dates)];
  if (ds.length) await env.DB.batch(ds.map((d) => stmt.bind(ctx.now, d)));
}

async function syncCycles(env: Env, ctx: SyncCtx, startIso: string): Promise<number> {
  // Recoveries and sleeps sort by the sleep, which starts the cycle: look a day further back.
  const earlier = new Date(Date.parse(startIso) - DAY_MS).toISOString();
  const [cycles, recoveries, sleeps] = await Promise.all([
    collect<ApiCycle>(env, "/v2/cycle", startIso),
    collect<ApiRecovery>(env, "/v2/recovery", earlier),
    // Optional: a connection made without read:sleep just has no sleep columns.
    collect<ApiSleep>(env, "/v2/activity/sleep", earlier).catch(() => [] as ApiSleep[]),
  ]);
  const recByCycle = new Map(recoveries.map((r) => [r.cycle_id, r]));
  const sleepById = new Map(sleeps.map((s) => [s.id, s]));
  const sleepByCycle = new Map(
    sleeps.filter((s) => !s.nap && s.cycle_id != null).map((s) => [s.cycle_id!, s]),
  );
  const days: string[] = [];
  for (const c of cycles) {
    const rec = recByCycle.get(c.id);
    const sleep = (rec?.sleep_id && sleepById.get(rec.sleep_id)) || sleepByCycle.get(c.id);
    const td = await upsertCycle(env, ctx, c, rec, sleep);
    if (td) days.push(td);
  }
  await refreshEnergy(env, ctx, days);
  return days.length;
}

export interface WhoopSyncResult {
  from: string;
  workouts: number;
  cycles: number;
}

/**
 * Pull everything from just before the newest Whoop row we hold (CSV or API) —
 * at least the last 3 days — so a missed webhook or a broken connection is
 * filled in on the next run. Capped at 400 days back.
 */
export async function syncSinceLatest(env: Env): Promise<WhoopSyncResult> {
  const ctx = await syncContext(env);
  const latest = await env.DB.prepare(
    "SELECT MAX(occurred_at) t FROM whoop_data WHERE file IN ('workouts', 'cycles')",
  ).first<{ t: string | null }>();
  const now = Date.now();
  const fromLatest = latest?.t ? Date.parse(latest.t) - 2 * DAY_MS : now - 90 * DAY_MS;
  const from = new Date(
    Math.max(now - MAX_BACKFILL_DAYS * DAY_MS, Math.min(fromLatest, now - 3 * DAY_MS)),
  ).toISOString();

  try {
    let workouts = 0;
    for (const w of await collect<ApiWorkout>(env, "/v2/activity/workout", from)) {
      if (await upsertWorkout(env, ctx, w)) workouts++;
    }
    const cycles = await syncCycles(env, ctx, from);
    await env.DB.prepare("UPDATE whoop_auth SET last_sync_at = ?, last_sync_error = NULL WHERE id = 1")
      .bind(nowIso())
      .run();
    return { from, workouts, cycles };
  } catch (e) {
    await env.DB.prepare("UPDATE whoop_auth SET last_sync_error = ? WHERE id = 1")
      .bind(String((e as Error).message).slice(0, 500))
      .run();
    throw e;
  }
}

export const TOUCH_INTERVAL_MS = 15 * 60_000;

/**
 * Called when the app is opened: start a background sync if the last one began
 * over 15 minutes ago. The conditional UPDATE claims the slot, so opening the
 * app on two devices at once still runs one sync. Returns whether it started.
 */
export async function claimTouchSync(env: Env): Promise<boolean> {
  if (!whoopConfigured(env)) return false;
  const now = Date.now();
  const r = await env.DB.prepare(
    `UPDATE whoop_auth SET last_sync_at = ?
      WHERE id = 1 AND (last_sync_at IS NULL OR last_sync_at < ?)`,
  )
    .bind(new Date(now).toISOString(), new Date(now - TOUCH_INTERVAL_MS).toISOString())
    .run();
  return r.meta.changes === 1;
}

/** Nightly safety net (cron): no-op unless configured and connected. */
export async function whoopNightly(env: Env): Promise<void> {
  if (!whoopConfigured(env) || !(await readAuth(env))) return;
  await syncSinceLatest(env);
}
