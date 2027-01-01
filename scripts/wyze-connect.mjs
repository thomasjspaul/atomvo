// Connect the Wyze scale sync by logging in from this machine.
//
// Wyze limits logins by network address, and the app logs in from Cloudflare's
// shared ones, so the form in Settings can be refused (HTTP 429). This logs in
// from here instead, sets a new random WYZE_TOKEN_KEY on the Worker and stores the
// encrypted tokens in D1. It never prints or saves the password, API key or tokens.
//
//   node scripts/wyze-connect.mjs [--env <name>]
//
// Needs wrangler signed in and the migrations applied. If Wyze rate limits this
// too, wait at least an hour before trying again.
import { createHash, randomBytes, randomUUID, webcrypto } from "node:crypto";
import { execFileSync } from "node:child_process";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const envAt = process.argv.indexOf("--env");
const ENV_ARGS = envAt > 0 ? ["--env", process.argv[envAt + 1]] : [];
const AUTH = process.env.WYZE_AUTH_URL ?? "https://auth-prod.api.wyze.com";
// public constant of the Wyze Android app
const APP_KEY = "RckMFKbsds5p6QY3COEXc2ABwNTYY0q18ziEiSEm";
const phoneId = randomUUID();
const md5 = (s) => createHash("md5").update(s).digest("hex");

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
let hide = false;
const write = rl._writeToOutput?.bind(rl);
rl._writeToOutput = (s) => { if (!hide) write(s); };
async function ask(label, secret = false) {
  process.stdout.write(label);
  hide = secret;
  const { value, done } = await lines.next();
  hide = false;
  if (secret) process.stdout.write("\n");
  if (done || !value.trim()) throw new Error("nothing entered, stopping");
  return secret ? value : value.trim();
}

async function call(what, url, init) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  const text = await r.text();
  if (r.status === 429) throw new Error(`${what}: Wyze is rate limiting (429). Wait an hour before trying again.`);
  let j;
  try { j = JSON.parse(text); } catch { throw new Error(`${what}: HTTP ${r.status}, not JSON`); }
  const code = j.errorCode ?? (j.code != null && String(j.code) !== "1" ? j.code : null);
  if (!r.ok || code != null) {
    throw new Error(`${what}: HTTP ${r.status}, code ${code}, ${j.description ?? j.msg ?? j.message ?? "no message"}`);
  }
  return j;
}
const post = (what, url, headers, body) =>
  call(what, url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

async function login() {
  const email = await ask("Wyze email: ");
  const password = md5(md5(md5(await ask("Wyze password (hidden): ", true))));
  const keyid = await ask("Wyze Key ID: ");
  const apikey = (await ask("Wyze API key (hidden): ", true)).trim();
  const headers = { keyid, apikey, "user-agent": "atomvo" };
  const r = await post("Login", `${AUTH}/api/user/login`, headers, { email, password });
  if (r.access_token) return r;
  const opts = r.mfa_options ?? [];
  let mfa_type, verification_id;
  if (opts.includes("TotpVerificationCode")) {
    mfa_type = "TotpVerificationCode";
    verification_id = r.mfa_details.totp_apps[0].app_id;
  } else if (opts.includes("PrimaryPhone")) {
    mfa_type = "PrimaryPhone";
    const q = new URLSearchParams({ mfaPhoneType: "Primary", sessionId: r.sms_session_id, userId: r.user_id });
    verification_id = (await post("SMS code", `${AUTH}/user/login/sendSmsCode?${q}`, { "x-api-key": APP_KEY }, {})).session_id;
  } else throw new Error(`Login: no token, and unsupported 2FA (${opts.join(", ") || "none listed"})`);
  const verification_code = await ask("Wyze 2FA code: ");
  const t = await post("2FA", `${AUTH}/user/login`, { "x-api-key": APP_KEY, "phone-id": phoneId },
    { email, password, mfa_type, verification_id, verification_code });
  if (!t.access_token) throw new Error("2FA: Wyze rejected the code");
  return { user_id: r.user_id, ...t };
}

const DRY = process.env.DRY_RUN === "1"; // testing only: prints the (secret) commands instead of running them
async function encrypt(secret, plain) {
  const enc = new TextEncoder();
  const k = await webcrypto.subtle.importKey("raw", await webcrypto.subtle.digest("SHA-256", enc.encode(secret)), "AES-GCM", false, ["encrypt"]);
  const iv = randomBytes(12);
  return Buffer.concat([iv, Buffer.from(await webcrypto.subtle.encrypt({ name: "AES-GCM", iv }, k, enc.encode(plain)))]).toString("base64");
}
function wrangler(what, args, input) {
  if (DRY) return console.log(`DRY ${JSON.stringify({ args, input })}`);
  try { execFileSync("npx", ["wrangler", ...args, ...ENV_ARGS], { cwd: REPO, input, stdio: ["pipe", "pipe", "pipe"], timeout: 60_000 }); }
  catch { throw new Error(`${what} failed (is wrangler signed in?)`); }
}
async function main() {
  const t = await login();
  rl.close();
  console.log("Login: OK");
  if (!t.refresh_token || !t.user_id) throw new Error("Wyze's login reply was missing information");
  const key = randomBytes(32).toString("base64");
  const vals = [await encrypt(key, t.access_token), await encrypt(key, t.refresh_token),
    new Date(Date.now() + 23 * 3600_000).toISOString(), String(t.user_id), phoneId, new Date().toISOString()];
  const q = vals.map((v) => `'${v.replaceAll("'", "''")}'`).join(", ");
  wrangler("Setting WYZE_TOKEN_KEY", ["secret", "put", "WYZE_TOKEN_KEY"], key);
  console.log("Encryption key: set");
  wrangler("Saving the connection", ["d1", "execute", "DB", "--remote", "--yes", "--command",
    `INSERT OR REPLACE INTO wyze_auth (id, access_token_enc, refresh_token_enc, expires_at, wyze_user_id, phone_id, connected_at) VALUES (1, ${q})`]);
  console.log("Connection: saved. Open atomvo → Settings → Wyze scale sync and tap Sync now.");
}
main().then(() => process.exit(0), (e) => { rl.close(); console.error(`\nStopped. ${e.message}`); process.exit(1); });
