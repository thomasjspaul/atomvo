// Wyze scale sync. Wyze has no public API for scales, so this uses the cloud API
// behind the Wyze app, as Home Assistant and wyze-sdk do. Wyze can change it
// without notice; the .xlsx export (upload or email) stays as the fallback.
//
// Logging in needs the account email + password, a developer API key and, if the
// account has 2FA, a code. Only the resulting tokens are kept, encrypted. They
// cover the whole Wyze account, so this file only ever makes read calls.
// Protocol reference: https://github.com/shauntarves/wyze-sdk
import { createHash, createHmac } from "node:crypto";
import type { Env } from "./env";
import type { WyzeCodeTicket, WyzeConnectResult, WyzeImportResult } from "../shared/types";
import { effectiveTimezone, getSettings, nowIso, rolloverHour } from "./db";
import { trackingDate } from "./time";
import { decryptToken, encryptToken } from "./tokenCrypto";
import { saveWyzeMeasurements, type WyzeMeasurement } from "./wyze";

const AUTH_BASE = "https://auth-prod.api.wyze.com";
const API_BASE = "https://api.wyzecam.com";
const SCALE_BASE = "https://wyze-pluto-service.wyzecam.com"; // every scale after the original one

// Constants of the Wyze Android app, the same for every user. Not secrets of ours.
const APP_ID = "9319141212m2ik";
const APP_SIGNING_KEY = "wyze_app_secret_key_132";
const APP_LOGIN_KEY = "RckMFKbsds5p6QY3COEXc2ABwNTYY0q18ziEiSEm";
const APP_VERSION = "2.19.14";
const SC = "a626948714654991afd3c0dbd7cdb901";
const SV_REFRESH = "d91914dd28b7492ab9dd17f7707d35a3";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const TOKEN_LIFE_MS = 23 * 3_600_000; // access tokens last about a day; Wyze doesn't say when they end
const LOCK_MS = 30_000;
const TIMEOUT_MS = 20_000;
const OVERLAP_MS = 7 * DAY_MS;
const MAX_BACKFILL_MS = 400 * DAY_MS;
const WINDOW_MS = 90 * DAY_MS;
const TOUCH_INTERVAL_MS = 15 * MINUTE_MS;

export const wyzeConfigured = (env: Env) => Boolean(env.WYZE_TOKEN_KEY);

/** Wyze answered, but refused the login or token: retrying can't help. */
export class WyzeAuthError extends Error {}

const md5 = (s: string) => createHash("md5").update(s).digest("hex");
const TOKEN_REJECTED = new Set(["2001", "2002"]); // access / refresh token no longer valid

interface WyzeReply {
  code?: string | number;
  errorCode?: string | number;
  msg?: string;
  description?: string;
  data?: unknown;
  [k: string]: unknown;
}

async function request(what: string, url: string, init: RequestInit): Promise<WyzeReply> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  if (res.status === 429) {
    throw new Error("Wyze is limiting requests right now. Wait an hour before trying again.");
  }
  let j: WyzeReply | null = null;
  try {
    j = JSON.parse(text) as WyzeReply;
  } catch {
    // handled below
  }
  const code = j?.errorCode ?? j?.code;
  const failed = j?.errorCode != null || (j?.code != null && String(j.code) !== "1");
  if (res.status === 401 || (failed && TOKEN_REJECTED.has(String(code)))) {
    throw new WyzeAuthError(`${what}: Wyze rejected the login`);
  }
  if (!j || !res.ok || failed) {
    const why = j?.description ?? j?.msg ?? "";
    throw new Error(`${what} failed (HTTP ${res.status}${code != null ? `, code ${code}` : ""}) ${why}`.trim());
  }
  return j;
}

const postJson = (what: string, url: string, headers: Record<string, string>, body: unknown) =>
  request(what, url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

// ---- login ----

export interface WyzeCredentials {
  email: string;
  password: string;
  key_id: string;
  api_key: string;
}

const hashPassword = (p: string) => md5(md5(md5(p))); // what the Wyze login expects

/** Step 1: password + API key. Connects, or returns what the 2FA step needs. */
export async function startLogin(env: Env, c: WyzeCredentials): Promise<WyzeConnectResult> {
  const phoneId = crypto.randomUUID();
  let r: WyzeReply;
  try {
    r = await postJson(
      "Wyze login",
      `${AUTH_BASE}/api/user/login`,
      { keyid: c.key_id, apikey: c.api_key, "User-Agent": "atomvo" },
      { email: c.email, password: hashPassword(c.password) },
    );
  } catch (e) {
    if (e instanceof WyzeAuthError || /code 1000\b/.test((e as Error).message)) {
      throw new WyzeAuthError("Wyze didn't accept the email, password or API key.");
    }
    throw e;
  }
  if (r.access_token) {
    await saveLogin(env, r, String(r.user_id ?? ""), phoneId);
    return { status: "connected" };
  }

  const options = (r.mfa_options as string[] | null) ?? [];
  const user_id = String(r.user_id ?? "");
  if (options.includes("TotpVerificationCode")) {
    const apps = (r.mfa_details as { totp_apps?: { app_id: string }[] } | null)?.totp_apps;
    if (!apps?.[0]) throw new Error("Wyze asked for an authenticator code but listed no app.");
    return {
      status: "code",
      ticket: { mfa_type: "TotpVerificationCode", verification_id: apps[0].app_id, user_id, phone_id: phoneId },
    };
  }
  if (options.includes("PrimaryPhone")) {
    const q = new URLSearchParams({
      mfaPhoneType: "Primary",
      sessionId: String(r.sms_session_id ?? ""),
      userId: user_id,
    });
    const sms = await postJson(
      "Wyze text message",
      `${AUTH_BASE}/user/login/sendSmsCode?${q}`,
      { "X-API-Key": APP_LOGIN_KEY },
      {},
    );
    return {
      status: "code",
      ticket: { mfa_type: "PrimaryPhone", verification_id: String(sms.session_id ?? ""), user_id, phone_id: phoneId },
    };
  }
  throw new Error("Wyze asked for a kind of two-factor login that isn't supported here.");
}

/** Step 2, only for accounts with 2FA. */
export async function finishLogin(
  env: Env,
  c: Pick<WyzeCredentials, "email" | "password">,
  t: WyzeCodeTicket,
  code: string,
): Promise<void> {
  const rejected = "Wyze didn't accept that code. Check it and try again.";
  let r: WyzeReply;
  try {
    r = await postJson(
      "Wyze login code",
      `${AUTH_BASE}/user/login`,
      { "X-API-Key": APP_LOGIN_KEY, "Phone-Id": t.phone_id },
      {
        email: c.email,
        password: hashPassword(c.password),
        mfa_type: t.mfa_type,
        verification_id: t.verification_id,
        verification_code: code,
      },
    );
  } catch (e) {
    if (e instanceof WyzeAuthError) throw new WyzeAuthError(rejected);
    throw e;
  }
  if (!r.access_token) throw new WyzeAuthError(rejected);
  await saveLogin(env, r, String(r.user_id ?? t.user_id), t.phone_id);
}

async function saveLogin(env: Env, r: WyzeReply, userId: string, phoneId: string): Promise<void> {
  if (!r.refresh_token || !userId) throw new Error("Wyze's login reply was missing information.");
  await env.DB.prepare(
    `INSERT INTO wyze_auth (id, access_token_enc, refresh_token_enc, expires_at, wyze_user_id, phone_id, connected_at)
     VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET access_token_enc = excluded.access_token_enc,
       refresh_token_enc = excluded.refresh_token_enc, expires_at = excluded.expires_at,
       wyze_user_id = excluded.wyze_user_id, phone_id = excluded.phone_id,
       connected_at = excluded.connected_at, last_sync_error = NULL, refresh_lock_until = NULL,
       history_synced_at = NULL`,
  )
    .bind(
      await encryptToken(env.WYZE_TOKEN_KEY!, String(r.access_token)),
      await encryptToken(env.WYZE_TOKEN_KEY!, String(r.refresh_token)),
      new Date(Date.now() + TOKEN_LIFE_MS).toISOString(),
      userId,
      phoneId,
      nowIso(),
    )
    .run();
}

// ---- tokens ----

export interface WyzeAuthRow {
  access_token_enc: string;
  refresh_token_enc: string | null;
  expires_at: string;
  wyze_user_id: string;
  phone_id: string;
  connected_at: string;
  last_sync_at: string | null;
  last_sync_error: string | null;
  refresh_lock_until: string | null;
  history_synced_at: string | null;
}

export const readWyzeAuth = (env: Env) =>
  env.DB.prepare("SELECT * FROM wyze_auth WHERE id = 1").first<WyzeAuthRow>();

export async function disconnectWyze(env: Env): Promise<void> {
  await env.DB.prepare("DELETE FROM wyze_auth WHERE id = 1").run();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LOGIN_AGAIN = "Wyze needs you to log in again (Settings → Wyze scale sync).";

/**
 * A valid access token. Renewing replaces the refresh token too, so only the
 * request that wins the D1 lock renews; others wait for the new one. `stale` is
 * a token Wyze just refused. A rejected refresh token is dropped, never resent:
 * repeating it can't work and gets the caller rate limited.
 */
async function accessToken(env: Env, stale?: string): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await readWyzeAuth(env);
    if (!row) throw new WyzeAuthError("Wyze is not connected");
    const current = await decryptToken(env.WYZE_TOKEN_KEY!, row.access_token_enc);
    if (current !== stale && Date.parse(row.expires_at) > Date.now()) return current;
    if (!row.refresh_token_enc) throw new WyzeAuthError(LOGIN_AGAIN);

    const lock = await env.DB.prepare(
      `UPDATE wyze_auth SET refresh_lock_until = ?
        WHERE id = 1 AND access_token_enc = ? AND (refresh_lock_until IS NULL OR refresh_lock_until < ?)`,
    )
      .bind(new Date(Date.now() + LOCK_MS).toISOString(), row.access_token_enc, nowIso())
      .run();
    if (lock.meta.changes !== 1) {
      await sleep(1500);
      continue;
    }
    try {
      const r = await postJson("Wyze token renewal", `${API_BASE}/app/user/refresh_token`, {}, {
        access_token: current,
        refresh_token: await decryptToken(env.WYZE_TOKEN_KEY!, row.refresh_token_enc),
        app_name: "com.hualai",
        app_ver: `com.hualai___${APP_VERSION}`,
        app_version: APP_VERSION,
        phone_id: row.phone_id,
        phone_system_type: "2",
        sc: SC,
        sv: SV_REFRESH,
        ts: Date.now(),
      });
      const t = r.data as { access_token?: string; refresh_token?: string } | null;
      if (!t?.access_token || !t.refresh_token) throw new Error("Wyze token renewal returned no token");
      await env.DB.prepare(
        `UPDATE wyze_auth SET access_token_enc = ?, refresh_token_enc = ?, expires_at = ?,
           refresh_lock_until = NULL WHERE id = 1`,
      )
        .bind(
          await encryptToken(env.WYZE_TOKEN_KEY!, t.access_token),
          await encryptToken(env.WYZE_TOKEN_KEY!, t.refresh_token),
          new Date(Date.now() + TOKEN_LIFE_MS).toISOString(),
        )
        .run();
      return t.access_token;
    } catch (e) {
      const rejected = e instanceof WyzeAuthError;
      await env.DB.prepare(
        `UPDATE wyze_auth SET refresh_lock_until = NULL${rejected ? ", refresh_token_enc = NULL" : ""} WHERE id = 1`,
      ).run();
      throw rejected ? new WyzeAuthError(LOGIN_AGAIN) : e;
    }
  }
  throw new Error("Timed out waiting for a Wyze token renewal");
}

// ---- readings ----

interface WyzeRecord {
  measure_ts: number;
  weight: number | null;
  is_delete?: number;
  [k: string]: unknown;
}

function fetchRange(row: WyzeAuthRow, token: string, from: number, to: number): Promise<WyzeReply> {
  const p: Record<string, string> = {
    family_member_id: row.wyze_user_id,
    start_time: String(from),
    end_time: String(to),
    forward: "0",
    nonce: String(Date.now()),
  };
  const signed = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("&");
  return request("Wyze scale readings", `${SCALE_BASE}/plugin/pluto/get_record_range?${new URLSearchParams(p)}`, {
    headers: {
      access_token: token,
      appid: APP_ID,
      appinfo: `wyze_android_${APP_VERSION}`,
      phoneid: row.phone_id,
      "User-Agent": `wyze_android_${APP_VERSION}`,
      requestid: md5(md5(p.nonce)),
      signature2: createHmac("md5", md5(token + APP_SIGNING_KEY)).update(signed).digest("hex"),
    },
  });
}

const PRIVATE_FIELDS = new Set(["mac", "user_id", "device_id", "family_member_id"]);

/**
 * API record -> the same columns and units as the export. Checked against 14
 * export rows: identical apart from skeletal muscle, which the API gives in kg,
 * and the percentages/masses the export derives from weight and body fat.
 */
export function mapRecord(r: WyzeRecord, appTz: string, roll: number): WyzeMeasurement | null {
  const n = (k: string): number | null => {
    const v = r[k];
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null; // 0 = not measured
  };
  const weight = n("weight");
  const ts = n("measure_ts");
  if (weight == null || ts == null || r.is_delete === 1) return null;
  const round = (v: number, d: number) => Number(v.toFixed(d));
  const ofWeight = (kg: number | null) => (kg == null ? null : round((kg / weight) * 100, 1));
  // The export cuts times to the minute; do the same so both paths hit one row.
  const at = new Date(Math.floor(ts / MINUTE_MS) * MINUTE_MS);
  const fatPct = n("body_fat");
  const fatKg = fatPct == null ? null : (weight * fatPct) / 100;
  return {
    measured_at: at.toISOString(),
    tracking_date: trackingDate(at, appTz, roll),
    weight_kg: round(weight, 2),
    body_fat_pct: fatPct,
    bmi: n("bmi"),
    muscle_mass_kg: n("muscle"),
    muscle_mass_pct: ofWeight(n("muscle")),
    body_water_pct: n("body_water"),
    lean_mass_kg: fatKg == null ? null : round(weight - fatKg, 2),
    fat_mass_kg: fatKg == null ? null : round(fatKg, 2),
    bone_mass_kg: n("bone_mineral"),
    protein_pct: n("protein"),
    visceral_fat: n("body_vfr"),
    bmr_kcal: n("bmr"),
    metabolic_age: n("metabolic_age"),
    skeletal_muscle_pct: ofWeight(n("skeletal_muscle")),
    subcutaneous_fat_pct: n("subcutaneous_fat"),
    raw: Object.fromEntries(Object.entries(r).filter(([k]) => !PRIVATE_FIELDS.has(k))),
  };
}

export interface WyzeSyncResult {
  new: number;
  latest: WyzeImportResult["latest"];
}

/**
 * Fetch everything since a week before the newest stored reading, so gaps fill in. The first
 * sync of a connection goes all the way back, to add per-limb data to older export rows.
 */
export async function syncWyze(env: Env): Promise<WyzeSyncResult> {
  try {
    const row = await readWyzeAuth(env);
    if (!row) throw new WyzeAuthError("Wyze is not connected");
    const newest = await env.DB.prepare(
      "SELECT MAX(measured_at) m FROM weights WHERE source = 'wyze_scale'",
    ).first<{ m: string | null }>();
    const now = Date.now();
    const since = row.history_synced_at && newest?.m ? Date.parse(newest.m) - OVERLAP_MS : 0;
    const from = Math.max(since, now - MAX_BACKFILL_MS);

    let token = await accessToken(env);
    const records: WyzeRecord[] = [];
    for (let start = from; start < now; start += WINDOW_MS) {
      const end = Math.min(start + WINDOW_MS, now);
      let r: WyzeReply;
      try {
        r = await fetchRange(row, token, start, end);
      } catch (e) {
        if (!(e instanceof WyzeAuthError)) throw e;
        token = await accessToken(env, token);
        r = await fetchRange(row, token, start, end);
      }
      if (r.data != null && !Array.isArray(r.data)) throw new Error("Wyze sent readings in an unexpected format");
      records.push(...((r.data as WyzeRecord[] | null) ?? []));
    }

    const s = await getSettings(env);
    const appTz = effectiveTimezone(env, s);
    const roll = rolloverHour(env, s);
    const rows = records
      .sort((a, b) => a.measure_ts - b.measure_ts)
      .map((r) => mapRecord(r, appTz, roll))
      .filter((r) => r != null);
    const saved = rows.length ? await saveWyzeMeasurements(env, rows) : null;
    await env.DB.prepare(
      `UPDATE wyze_auth SET last_sync_at = ?1, last_sync_error = NULL,
         history_synced_at = COALESCE(history_synced_at, ?1) WHERE id = 1`,
    )
      .bind(nowIso())
      .run();
    return { new: saved?.new ?? 0, latest: saved?.latest ?? null };
  } catch (e) {
    await env.DB.prepare("UPDATE wyze_auth SET last_sync_error = ? WHERE id = 1")
      .bind((e as Error).message.slice(0, 500))
      .run();
    throw e;
  }
}

/** App opened: claim a sync slot if the last one began 15+ minutes ago (see claimTouchSync for Whoop). */
export async function claimWyzeTouch(env: Env): Promise<boolean> {
  if (!wyzeConfigured(env)) return false;
  const now = Date.now();
  const r = await env.DB.prepare(
    `UPDATE wyze_auth SET last_sync_at = ?
      WHERE id = 1 AND refresh_token_enc IS NOT NULL AND (last_sync_at IS NULL OR last_sync_at < ?)`,
  )
    .bind(new Date(now).toISOString(), new Date(now - TOUCH_INTERVAL_MS).toISOString())
    .run();
  return r.meta.changes === 1;
}

/** Nightly cron: no-op unless configured, connected and still logged in. */
export async function wyzeNightly(env: Env): Promise<void> {
  if (!wyzeConfigured(env) || !(await readWyzeAuth(env))?.refresh_token_enc) return;
  await syncWyze(env);
}
