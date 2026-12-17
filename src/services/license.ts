import crypto from "node:crypto";
import type { DbOrTx } from "../lib/db.ts";
import { getSetting, setSetting } from "./settings.ts";
import { LICENSE_PUBLIC_KEY, LICENSE_REQUIRED, LICENSE_SERVER_URL } from "./license-config.ts";

/**
 * A NovaVault site needs a license key. The key is checked against the vendor's license server; the server answers with a
 * message signed by the vendor's private key, which this site can verify (but not forge) with the public key built in.
 * The signed answer is good for 72 hours, the site re-checks about twice a day, and if the license server is briefly
 * unreachable the last good answer keeps working until it runs out.
 *
 * Honest limit: this is source code the buyer holds. It stops casual copying and lets you switch keys off; it cannot stop
 * someone who edits the code. Treat it as a lock on a door, not a vault.
 */

export const K = { key: "license.key", token: "license.token", instance: "license.instance", reason: "license.reason", tried: "license.tried" } as const;
const RECHECK_MS = 12 * 3_600_000;       // ask the license server again after this long
const RETRY_MS = 5 * 60_000;             // ...but not more often than this when it keeps failing
const CACHE_MS = 30_000;                 // decisions are remembered in memory for this long

export type LicenseStatus = {
  licensed: boolean;
  configured: boolean;
  licensee: string | null;
  expires: string | null;
  validUntil: string | null;
  reason: string | null;       // why not licensed, as a short code
  hasKey: boolean;
};

export type LicenseEnv = { url: string; publicKey: string };

/** The vendor values. A test/dev override is allowed only when NOVAVAULT_LICENSE_DEV=1 is set on purpose. */
export function licenseEnv(env: NodeJS.ProcessEnv = process.env): LicenseEnv {
  if (env.NOVAVAULT_LICENSE_DEV === "1" && env.NOVAVAULT_LICENSE_URL && env.NOVAVAULT_LICENSE_PUBKEY) return { url: env.NOVAVAULT_LICENSE_URL, publicKey: env.NOVAVAULT_LICENSE_PUBKEY };
  return { url: LICENSE_SERVER_URL, publicKey: LICENSE_PUBLIC_KEY };
}

const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
function pubKeyObject(b64: string): crypto.KeyObject | null {
  try { const raw = Buffer.from(b64, "base64"); return raw.length === 32 ? crypto.createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki" }) : null; } catch { return null; }
}

type Payload = { product: string; licensee: string; instance: string; nonce: string; expires: string | null; issuedAt: string; validUntil: string };
export type StoredToken = { payload: string; sig: string; checkedAt: string };

/** Pure check of a signed answer. Returns the payload when it is genuine, for this site, and still in date. */
export function checkToken(t: { payload: string; sig: string }, publicKeyB64: string, instance: string, now: Date): { ok: true; p: Payload } | { ok: false; reason: string } {
  const pk = pubKeyObject(publicKeyB64);
  if (!pk) return { ok: false, reason: "not_configured" };
  let good = false;
  try { good = crypto.verify(null, Buffer.from(t.payload), pk, Buffer.from(t.sig, "base64")); } catch { good = false; }
  if (!good) return { ok: false, reason: "bad_signature" };
  let p: Payload;
  try { p = JSON.parse(t.payload) as Payload; } catch { return { ok: false, reason: "bad_signature" }; }
  if (p.product !== "novavault" || p.instance !== instance) return { ok: false, reason: "wrong_site" };
  if (p.expires && new Date(p.expires) <= now) return { ok: false, reason: "expired" };
  if (new Date(p.validUntil) <= now) return { ok: false, reason: "stale" };
  return { ok: true, p };
}

async function instanceId(db: DbOrTx): Promise<string> {
  const have = await getSetting(db, K.instance);
  if (have) return have;
  const id = crypto.randomBytes(18).toString("base64url");
  await setSetting(db, K.instance, id);
  return (await getSetting(db, K.instance)) ?? id;
}

export async function currentKey(db: DbOrTx, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  return ((await getSetting(db, K.key)) ?? env.NOVAVAULT_LICENSE_KEY ?? "").trim().toUpperCase();
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type RefreshOpts = { fetchImpl?: Fetch; now?: Date; env?: NodeJS.ProcessEnv };

/** Asks the license server now. Returns a short reason code when the answer is "no", null when licensed, "unreachable" on network trouble. */
export async function refreshLicense(db: DbOrTx, opts: RefreshOpts = {}): Promise<string | null> {
  const now = opts.now ?? new Date();
  const cfg = licenseEnv(opts.env);
  if (!cfg.url || !pubKeyObject(cfg.publicKey)) return "not_configured";
  const key = await currentKey(db, opts.env);
  if (!key) return "no_key";
  const instance = await instanceId(db);
  const nonce = crypto.randomBytes(16).toString("base64url");
  await setSetting(db, K.tried, now.toISOString());
  let res: Response, data: { ok?: boolean; reason?: string; payload?: string; sig?: string };
  try {
    res = await (opts.fetchImpl ?? fetch)(cfg.url.replace(/\/+$/, "") + "/v1/verify", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, instance, nonce, host: (opts.env ?? process.env).VERCEL_URL ?? "" }), signal: AbortSignal.timeout(6000),
    });
    data = (await res.json()) as typeof data;
  } catch { return "unreachable"; }
  if (!data.ok || !data.payload || !data.sig) {
    const reason = typeof data.reason === "string" && /^[a-z_]{3,30}$/.test(data.reason) ? data.reason : "refused";
    if (res.status === 429 || res.status >= 500) return "unreachable";   // a busy or broken server is not a "no"
    await setSetting(db, K.token, ""); await setSetting(db, K.reason, reason);
    return reason;
  }
  const ok = checkToken({ payload: data.payload, sig: data.sig }, cfg.publicKey, instance, now);
  if (!ok.ok) return "bad_answer";
  if (ok.p.nonce !== nonce) return "bad_answer";   // an old recorded answer replayed to us
  await setSetting(db, K.token, JSON.stringify({ payload: data.payload, sig: data.sig, checkedAt: now.toISOString() } satisfies StoredToken));
  await setSetting(db, K.reason, "");
  return null;
}

let cache: { at: number; sig: string; status: LicenseStatus } | null = null;
let inflight: Promise<LicenseStatus> | null = null;
export function resetLicenseCache(): void { cache = null; inflight = null; }

/** Changes whenever the saved key, answer or reason changes, even if another part of the app (another bundle) did it. */
async function stateSignature(db: DbOrTx): Promise<string> {
  const rows = await db.setting.findMany({ where: { key: { in: [K.key, K.token, K.reason] } }, select: { key: true, updatedAt: true } });
  return rows.map((r) => `${r.key}:${r.updatedAt.getTime()}`).sort().join("|");
}

async function evaluate(db: DbOrTx, opts: RefreshOpts): Promise<LicenseStatus> {
  const now = opts.now ?? new Date();
  const cfg = licenseEnv(opts.env);
  const configured = !!cfg.url && !!pubKeyObject(cfg.publicKey);
  const key = await currentKey(db, opts.env);
  const base: LicenseStatus = { licensed: false, configured, licensee: null, expires: null, validUntil: null, reason: null, hasKey: !!key };
  if (!configured) return { ...base, reason: "not_configured" };
  if (!key) return { ...base, reason: "no_key" };
  const instance = await instanceId(db);
  const read = async (): Promise<{ st: StoredToken | null; check: ReturnType<typeof checkToken> | null }> => {
    const raw = await getSetting(db, K.token);
    if (!raw) return { st: null, check: null };
    try { const st = JSON.parse(raw) as StoredToken; return { st, check: checkToken(st, cfg.publicKey, instance, now) }; } catch { return { st: null, check: null }; }
  };
  let { st, check } = await read();
  const age = st ? now.getTime() - new Date(st.checkedAt).getTime() : Infinity;
  const lastTry = new Date((await getSetting(db, K.tried)) ?? 0).getTime();
  if ((!check || !check.ok || age > RECHECK_MS) && now.getTime() - lastTry > RETRY_MS) {
    const why = await refreshLicense(db, opts);
    ({ st, check } = await read());
    if (!check?.ok) return { ...base, reason: why ?? (check?.ok === false ? check.reason : "refused") };
  }
  if (check?.ok) return { ...base, licensed: true, licensee: check.p.licensee, expires: check.p.expires, validUntil: check.p.validUntil };
  return { ...base, reason: (await getSetting(db, K.reason)) || (check ? check.reason : "unreachable") };
}

/** The question every protected place asks. Remembered for 30 seconds unless the saved license data changed; never throws (a database problem counts as "not licensed"). */
export async function getLicenseStatus(db: DbOrTx, opts: RefreshOpts = {}): Promise<LicenseStatus> {
  const useCache = !opts.now;
  let sig = "";
  if (useCache) {
    try { sig = await stateSignature(db); } catch { sig = "?"; }
    if (cache && cache.sig === sig && Date.now() - cache.at < CACHE_MS) return cache.status;
    if (inflight) return inflight;
  }
  const run = evaluate(db, opts).catch((): LicenseStatus => ({ licensed: false, configured: true, licensee: null, expires: null, validUntil: null, reason: "error", hasKey: false }))
    .then(async (status) => { if (useCache) { let after = sig; try { after = await stateSignature(db); } catch { /* keep */ } cache = { at: Date.now(), sig: after, status }; } return status; });
  if (useCache) { inflight = run.finally(() => { inflight = null; }); return inflight; }
  return run;
}

export const REASON_TEXT: Record<string, string> = {
  not_configured: "This copy of NovaVault has no license server set up (the seller must run license-server/setup).",
  no_key: "No license key has been entered yet.",
  unknown_key: "That license key does not exist.",
  revoked: "This license was switched off by the seller.",
  expired: "This license has expired.",
  instance_limit: "This license is already used on the maximum number of websites.",
  unreachable: "The license server could not be reached (and there is no recent valid answer saved).",
  bad_answer: "The license server's answer could not be verified.",
  bad_signature: "The saved license answer is not genuine.",
  wrong_site: "The saved license answer belongs to a different website.",
  stale: "The saved license answer ran out and the license server could not be reached.",
  refused: "The license server refused the key.",
  bad_request: "The license server did not understand the request.",
  rate_limited: "The license server is busy, try again in a minute.",
  error: "The license could not be checked (database problem).",
};
export const reasonText = (r: string | null) => (r ? REASON_TEXT[r] ?? `License problem (${r}).` : "");

/** Saves a key the admin typed and checks it at once. Returns null when it works, otherwise the reason code. */
export async function activateLicenseKey(db: DbOrTx, key: string, opts: RefreshOpts = {}): Promise<string | null> {
  const k = key.trim().toUpperCase();
  if (!/^TSL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(k)) return "unknown_key";
  await setSetting(db, K.key, k);
  await setSetting(db, K.tried, "");
  const why = await refreshLicense(db, opts);
  resetLicenseCache();
  return why;
}

/** Must this site have a valid license to run? Config default is in license-config.ts; NOVAVAULT_LICENSE_REQUIRED=1/0 overrides it. */
export function licenseRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = (env.NOVAVAULT_LICENSE_REQUIRED ?? "").trim().toLowerCase();
  if (["1", "true", "yes", "on", "required"].includes(v)) return true;
  if (["0", "false", "no", "off", "optional"].includes(v)) return false;
  return LICENSE_REQUIRED;
}
