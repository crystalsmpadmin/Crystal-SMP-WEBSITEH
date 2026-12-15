import type { Db, DbOrTx } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { parseCommandLines } from "../lib/commands.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Rank automation. When a rank is given or taken away, the site adds the commands of the plugins you switched on, in this order:
 * LuckPerms, TAB, PlaceholderAPI, NovaVault ("ts"). Each plugin has a list of command lines for "given" and for "taken away".
 * Placeholders: {player} and {uuid} (filled in by the plugin), {rank} (the rank id), {display} (display name without colour tags),
 * {prefix} (the rank's TAB prefix, or its display name plus a space), {lpGroup} (the LuckPerms group). A line that uses a
 * placeholder this rank has no value for (for example {lpGroup} on a rank without a LuckPerms group) is simply skipped.
 */
export const HOOK_IDS = ["luckperms", "tab", "papi", "ts"] as const;
export type HookId = (typeof HOOK_IDS)[number];
export interface Hook { enabled: boolean; grant: string[]; revoke: string[] }
export type RankHooks = Record<HookId, Hook>;

export const HOOK_LABELS: Record<HookId, string> = { luckperms: "LuckPerms", tab: "TAB", papi: "PlaceholderAPI", ts: "NovaVault (/ts)" };
export const HOOK_HELP: Record<HookId, string> = {
  luckperms: "Puts the player in the rank's LuckPerms group (only for ranks that have one). This is how it has always worked.",
  tab: "Sets the player's tab-list prefix. The syntax is from TAB's documentation as I remember it, so test it on your server and edit the lines if your TAB version differs.",
  papi: "PlaceholderAPI has no per-player rank command of its own, so nothing is added by default. Use this for anything you want run, for example papi parse {player} %luckperms_prefix%.",
  ts: "Commands of this plugin, for example ts info. Empty by default.",
};

export const DEFAULT_HOOKS: RankHooks = {
  luckperms: { enabled: true, grant: ["lp user {uuid} parent add {lpGroup}"], revoke: ["lp user {uuid} parent remove {lpGroup}"] },
  tab: { enabled: false, grant: ["tab player {player} tabprefix {prefix}"], revoke: ["tab player {player} tabprefix"] },
  papi: { enabled: false, grant: [], revoke: [] },
  ts: { enabled: false, grant: [], revoke: [] },
};

const KEY = "ranks.hooks";
const MAX_LINES = 10;
type Actor = { actorUserId?: string | null; actorLabel?: string | null };

function readHook(raw: unknown, def: Hook): Hook {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const lines = (v: unknown, fallback: string[]) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, MAX_LINES) : fallback);
  return { enabled: typeof o.enabled === "boolean" ? o.enabled : /^(enabled?|on|yes|true|1)$/i.test(String(o.enabled ?? "").trim()) ? true : /^(disabled?|off|no|false|0)$/i.test(String(o.enabled ?? "").trim()) ? false : def.enabled, grant: lines(o.grant, def.grant), revoke: lines(o.revoke, def.revoke) };
}

export async function getRankHooks(db: DbOrTx): Promise<RankHooks> {
  let raw: Record<string, unknown> = {};
  try { const j = JSON.parse((await getSetting(db, KEY)) ?? "{}"); if (j && typeof j === "object") raw = j as Record<string, unknown>; } catch { /* broken setting: use the defaults */ }
  return Object.fromEntries(HOOK_IDS.map((id) => [id, readHook(raw[id], DEFAULT_HOOKS[id])])) as RankHooks;
}

/** Checks and saves the hooks. Every line must be an allowed command (same rules as product commands). */
export async function setRankHooks(db: Db, input: Partial<Record<HookId, { enabled?: boolean; grant?: string; revoke?: string }>>, actor: Actor): Promise<RankHooks> {
  const cur = await getRankHooks(db);
  const next = { ...cur };
  for (const id of HOOK_IDS) {
    const i = input[id];
    if (!i) continue;
    next[id] = {
      enabled: i.enabled ?? cur[id].enabled,
      grant: i.grant === undefined ? cur[id].grant : parseCommandLines(i.grant, `${HOOK_LABELS[id]} "given" command`, MAX_LINES),
      revoke: i.revoke === undefined ? cur[id].revoke : parseCommandLines(i.revoke, `${HOOK_LABELS[id]} "taken away" command`, MAX_LINES),
    };
  }
  await db.$transaction(async (tx) => {
    await setSetting(tx, KEY, JSON.stringify(next));
    await writeAudit(tx, { ...actor, action: "rank.hooks", details: { enabled: HOOK_IDS.filter((x) => next[x].enabled) } });
  });
  return next;
}

export interface RankView { name: string; displayName: string; lpGroup: string | null; tabPrefix?: string | null }

const noTags = (s: string) => s.replace(/<[^>]*>/g, "");
const safe = (s: string, max = 120) => s.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max);

/** Values for the placeholders; an empty value means "this rank has none". */
export function rankValues(r: RankView): Record<string, string> {
  const display = safe(noTags(r.displayName)).trim();
  const explicit = r.tabPrefix && r.tabPrefix.trim() ? safe(r.tabPrefix) : "";
  return { rank: r.name, display, prefix: explicit || (display ? `${display} ` : ""), lpGroup: r.lpGroup ?? "" };
}

/** The hook commands for one rank, in the order LuckPerms, TAB, PlaceholderAPI, NovaVault. */
export function hookCommands(hooks: RankHooks, r: RankView, kind: "grant" | "revoke"): string[] {
  const v = rankValues(r);
  const out: string[] = [];
  for (const id of HOOK_IDS) {
    if (!hooks[id].enabled) continue;
    for (const line of hooks[id][kind]) {
      let skip = false;
      const filled = line.replace(/\{(rank|display|prefix|lpGroup)\}/g, (_m, k: string) => { if (!v[k]) skip = true; return v[k] ?? ""; });
      if (!skip && filled.trim()) out.push(filled.trim());
    }
  }
  return out;
}

export const checkTabPrefix = (v: string | null | undefined): string | null => {
  const t = (v ?? "").replace(/\s+$/g, "");
  if (!t.trim()) return null;
  if (t.length > 120 || /[\u0000-\u001f\u007f]/.test(t)) throw new AppError("VALIDATION", "TAB prefix must be up to 120 characters, one line");
  return t;
};
