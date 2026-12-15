import type { Db } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { writeAudit } from "../lib/audit.ts";
import { ALL_THEMES, getAppearance, setAppearance } from "./appearance.ts";
import { listCustomThemes } from "./themes.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Site templates: ready-made wording for the home page (plus a site name and starting theme) for each community that runs
 * this store. Pure presets, nothing here touches tokens or the shop.
 * "{every}" is replaced with the real earning interval (e.g. "1 hour").
 */
export interface SiteTemplate {
  id: string;
  label: string;
  about: string;
  siteName: string;
  theme: string;
  eyebrow: string;
  words: [string, string, string];
  tagline: string;
  coin: string;
  primary: string;
  secondary: string;
  steps: [string, string][];   // [title, text] x3
}

export const TEMPLATES: SiteTemplate[] = [
  {
    id: "default", label: "Plain token shop", about: "The original wording: Play. Earn. Spend.", siteName: "NovaVault", theme: "dark",
    eyebrow: "Minecraft token shop", words: ["Play.", "Earn.", "Spend."],
    tagline: "You earn 1 token for every {every} you play on the server (AFK time does not count). Tokens have no real-money value.",
    coin: "T", primary: "Create account", secondary: "Browse the shop",
    steps: [["Play", "Join the server and just play. Every {every} of real playtime pays 1 token."], ["Earn", "Tokens land in your account on their own. Link your Minecraft name on the site so they find you."], ["Spend", "Trade tokens for ranks, cosmetics and perks in the shop. Items are delivered in game."]],
  },
  {
    id: "arrow-blitz", label: "Arrow Blitz × MC", about: "For the Arrow Blitz community (Roblox) and its Minecraft server.", siteName: "Arrow Blitz × MC", theme: "sunset",
    eyebrow: "Arrow Blitz × Minecraft", words: ["Aim.", "Earn.", "Spend."],
    tagline: "One community, two worlds. Hop onto our Minecraft server and earn 1 token for every {every} you play (AFK time does not count). Tokens have no real-money value.",
    coin: "A", primary: "Join the squad", secondary: "Open the shop",
    steps: [["Join", "Arrow Blitz players, jump onto the Minecraft server. Same community, new world."], ["Earn", "Every {every} of real playtime pays 1 token. Link your Minecraft name on the site so it finds you."], ["Spend", "Trade tokens for ranks, cosmetics and perks. Everything is delivered in game."]],
  },
  {
    id: "sky-dash", label: "Sky Dash Gens", about: "For the Sky Dash Gens generator server.", siteName: "Sky Dash Gens", theme: "ocean",
    eyebrow: "Sky Dash Gens", words: ["Gen.", "Earn.", "Spend."],
    tagline: "Keep your gens running and earn 1 token for every {every} you play (AFK time does not count). Spend tokens on ranks and gen perks. Tokens have no real-money value.",
    coin: "S", primary: "Start generating", secondary: "Visit the shop",
    steps: [["Gen", "Place your generators and play. Every {every} of real playtime pays 1 token."], ["Earn", "Tokens land in your account on their own. Link your Minecraft name on the site so they find you."], ["Spend", "Trade tokens for ranks, cosmetics and perks in the shop. Items are delivered in game."]],
  },
  {
    id: "survival", label: "Survival SMP", about: "For a friendly survival server: builds, farms and a shared world.", siteName: "Survival SMP", theme: "forest",
    eyebrow: "Survival SMP", words: ["Build.", "Earn.", "Spend."],
    tagline: "Build, farm and explore, and earn 1 token for every {every} you play (AFK time does not count). Tokens have no real-money value.",
    coin: "S", primary: "Join the world", secondary: "See the shop",
    steps: [["Build", "Join the server and build your base. Every {every} of real playtime pays 1 token."], ["Earn", "Tokens land in your account on their own. Link your Minecraft name on the site so they find you."], ["Spend", "Trade tokens for ranks, cosmetics and perks in the shop. Items are delivered in game."]],
  },
  {
    id: "pvp-arena", label: "PvP Arena", about: "For a PvP / minigames server.", siteName: "PvP Arena", theme: "dracula",
    eyebrow: "PvP Arena", words: ["Fight.", "Earn.", "Spend."],
    tagline: "Win fights and earn 1 token for every {every} you play (AFK time does not count). Spend tokens on ranks and cosmetics. Tokens have no real-money value.",
    coin: "P", primary: "Enter the arena", secondary: "Open the shop",
    steps: [["Fight", "Jump into the arena. Every {every} of real playtime pays 1 token."], ["Earn", "Tokens land in your account on their own. Link your Minecraft name on the site so they find you."], ["Spend", "Trade tokens for ranks, kill effects and perks. Everything is delivered in game."]],
  },
  {
    id: "skyblock", label: "Skyblock", about: "For a skyblock / island server.", siteName: "Skyblock", theme: "mint",
    eyebrow: "Skyblock", words: ["Grow.", "Earn.", "Spend."],
    tagline: "Grow your island and earn 1 token for every {every} you play (AFK time does not count). Tokens have no real-money value.",
    coin: "I", primary: "Start your island", secondary: "Visit the shop",
    steps: [["Grow", "Expand your island. Every {every} of real playtime pays 1 token."], ["Earn", "Tokens land in your account on their own. Link your Minecraft name on the site so they find you."], ["Spend", "Trade tokens for ranks, island perks and cosmetics. Items are delivered in game."]],
  },
  {
    id: "cozy-town", label: "Cozy town", about: "A calm, friendly roleplay or town server.", siteName: "Cozy Town", theme: "rose",
    eyebrow: "Cozy Town", words: ["Relax.", "Earn.", "Spend."],
    tagline: "Hang out with friends and earn 1 token for every {every} you play (AFK time does not count). Tokens have no real-money value.",
    coin: "C", primary: "Move in", secondary: "Browse the shop",
    steps: [["Relax", "Join the town and settle in. Every {every} of real playtime pays 1 token."], ["Earn", "Tokens land in your account on their own. Link your Minecraft name on the site so they find you."], ["Spend", "Trade tokens for ranks, hats and perks. Items are delivered in game."]],
  },
];

const KEY = "site.template";
export const templateById = (id: string | null | undefined): SiteTemplate => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0]!;

// ---- templates the admins made or installed (stored as data; ids start with "t-") ----
const CUSTOM_KEY = "templates.custom";
export const MAX_CUSTOM_TEMPLATES = 20;
export type CustomTemplate = SiteTemplate;

const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  // no control characters, and not empty or too long
  return t.length > 0 && t.length <= max && !/[\u0000-\u001f\u007f]/.test(t) ? t : null;
};

/** Checks the wording fields of a template (shared by the make-a-template form and by imported packs). Returns the fields, or throws a plain-English error. */
export function checkTemplateFields(input: Record<string, unknown>): Omit<SiteTemplate, "id" | "theme"> {
  const need = (k: string, max: number, label: string): string => {
    const v = clean(input[k], max);
    if (v === null) throw new AppError("VALIDATION", `${label} must be 1 to ${max} characters (no line breaks)`);
    return v;
  };
  const words = Array.isArray(input.words) ? input.words : [];
  const steps = Array.isArray(input.steps) ? input.steps : [];
  if (words.length !== 3) throw new AppError("VALIDATION", "A template needs exactly 3 headline words");
  if (steps.length !== 3) throw new AppError("VALIDATION", "A template needs exactly 3 steps");
  const w = words.map((x, i) => { const v = clean(x, 16); if (v === null) throw new AppError("VALIDATION", `Headline word ${i + 1} must be 1 to 16 characters`); return v; }) as [string, string, string];
  const st = steps.map((x, i) => {
    const pair = Array.isArray(x) ? x : [];
    const title = clean(pair[0], 30), text = clean(pair[1], 220);
    if (title === null || text === null) throw new AppError("VALIDATION", `Step ${i + 1} needs a title (up to 30 characters) and a text (up to 220)`);
    return [title, text] as [string, string];
  }) as [string, string][];
  return {
    label: need("label", 40, "Template name"), about: need("about", 120, "Description"), siteName: need("siteName", 40, "Site name"),
    eyebrow: need("eyebrow", 40, "Small line above the title"), words: w, tagline: need("tagline", 300, "Tagline"),
    coin: need("coin", 3, "Coin letter"), primary: need("primary", 30, "Main button"), secondary: need("secondary", 30, "Second button"), steps: st,
  };
}

function parseCustom(raw: string | null): SiteTemplate[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    const out: SiteTemplate[] = [];
    for (const t of arr as Record<string, unknown>[]) {
      const id = String(t.id ?? "");
      if (!/^t-[a-z0-9-]{2,24}$/.test(id)) continue;
      try { out.push({ id, theme: String(t.theme ?? "dark"), ...checkTemplateFields(t) }); } catch { /* skip a broken entry */ }
    }
    return out;
  } catch { return []; }
}

export async function listCustomTemplates(db: Db): Promise<SiteTemplate[]> { return parseCustom(await getSetting(db, CUSTOM_KEY)); }
export async function allTemplates(db: Db): Promise<SiteTemplate[]> { return [...TEMPLATES, ...(await listCustomTemplates(db))]; }

type Actor = { actorUserId?: string | null; actorLabel?: string | null };

/** Adds or replaces (same id) a custom template. `theme` is a built-in theme name or a custom theme id (c-...). */
export async function saveCustomTemplate(db: Db, slug: string, fields: Omit<SiteTemplate, "id" | "theme">, theme: string, actor: Actor): Promise<SiteTemplate> {
  const s = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,22}$/.test(s)) throw new AppError("VALIDATION", "Template id: 2 to 22 letters, numbers or dashes");
  const t: SiteTemplate = { id: `t-${s}`, theme, ...fields };
  return db.$transaction(async (tx) => {
    const list = parseCustom(await getSetting(tx, CUSTOM_KEY));
    const at = list.findIndex((x) => x.id === t.id);
    if (at >= 0) list[at] = t; else {
      if (list.length >= MAX_CUSTOM_TEMPLATES) throw new AppError("VALIDATION", `At most ${MAX_CUSTOM_TEMPLATES} custom templates`);
      list.push(t);
    }
    await setSetting(tx, CUSTOM_KEY, JSON.stringify(list));
    await writeAudit(tx, { ...actor, action: "template.save", details: { id: t.id } });
    return t;
  });
}

export async function deleteCustomTemplate(db: Db, id: string, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => {
    const list = parseCustom(await getSetting(tx, CUSTOM_KEY));
    if (!list.some((t) => t.id === id)) throw new AppError("NOT_FOUND", "That template does not exist");
    await setSetting(tx, CUSTOM_KEY, JSON.stringify(list.filter((t) => t.id !== id)));
    if ((await getSetting(tx, KEY)) === id) await setSetting(tx, KEY, "default");   // a deleted template must not stay in use
    await writeAudit(tx, { ...actor, action: "template.delete", details: { id } });
  });
}

export async function getTemplate(db: Db): Promise<SiteTemplate> {
  const id = await getSetting(db, KEY);
  if (id && id.startsWith("t-")) return (await listCustomTemplates(db)).find((t) => t.id === id) ?? TEMPLATES[0]!;
  return templateById(id);
}

/** Switches the home-page wording; optionally also the site name and the site-wide theme. */
export async function applyTemplate(db: Db, id: string, alsoBranding: boolean, actor: Actor): Promise<SiteTemplate> {
  const t = (await allTemplates(db)).find((x) => x.id === id);
  if (!t) throw new AppError("VALIDATION", "Unknown template");
  await setSetting(db, KEY, t.id);
  if (alsoBranding) {
    const cur = await getAppearance(db);
    // a template whose theme was deleted since falls back to the dark theme instead of failing
    const known = ALL_THEMES.includes(t.theme) || (await listCustomThemes(db)).some((c) => c.id === t.theme);
    await setAppearance(db, { siteName: t.siteName, logoUrl: cur.logoUrl, backgroundUrl: cur.backgroundUrl, defaultTheme: known ? t.theme : "dark" }, actor);
  }
  return t;
}
