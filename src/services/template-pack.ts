import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { ALL_THEMES, THEME_COLORS } from "./appearance.ts";
import { COLOR_KEYS, FX_NAMES, listBuiltinOverrides, listCustomThemes, normHex, saveCustomTheme, type CustomTheme, type Fx, type ThemeColors } from "./themes.ts";
import { checkTemplateFields, saveCustomTemplate, allTemplates, listCustomTemplates, type SiteTemplate } from "./templates.ts";

/**
 * Template packs: one small JSON file that carries a site template (home page wording) and, optionally, a theme (six colours
 * and one animation picked from a fixed list). Packs are plain data. They never contain CSS text, scripts, links or images,
 * so installing a pack someone else made can change how the site looks and reads, and nothing else.
 */
export const PACK_FORMAT = "tokenstore-template";
export const PACK_VERSION = 1;
export const MAX_PACK_CHARS = 30_000;

export interface PackTheme { name: string; colors: ThemeColors; fx: Fx; fx1: string; fx2: string }
export interface Pack {
  format: typeof PACK_FORMAT; version: number;
  template: Omit<SiteTemplate, "id" | "theme">;
  theme?: PackTheme;
}

type Actor = { actorUserId?: string | null; actorLabel?: string | null };

export const slugify = (s: string): string => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 16) || "pack";

/** Builds the shareable pack for any template (built-in or installed). Built-in themes are exported as their six colours (the moving effects are not part of a pack). */
export async function buildPack(db: Db, templateId: string): Promise<Pack> {
  const t = (await allTemplates(db)).find((x) => x.id === templateId);
  if (!t) throw new AppError("NOT_FOUND", "That template does not exist");
  const { id: _id, theme, ...template } = t;
  void _id;
  const pack: Pack = { format: PACK_FORMAT, version: PACK_VERSION, template };
  const custom = (await listCustomThemes(db)).find((c) => c.id === theme);
  if (custom) pack.theme = { name: custom.name, colors: custom.colors, fx: custom.fx, fx1: custom.fx1, fx2: custom.fx2 };
  else if (ALL_THEMES.includes(theme)) {
    const colors = (await listBuiltinOverrides(db))[theme] ?? THEME_COLORS[theme]!;
    pack.theme = { name: theme.slice(0, 24), colors: { ...colors }, fx: "none", fx1: colors.accent, fx2: colors.text };
  }
  return pack;
}

export const packToText = (p: Pack): string => JSON.stringify(p, null, 2);

/** Reads and strictly checks pack text. Throws a plain-English error for anything that is not a good pack. */
export function parsePack(text: string): Pack {
  const raw = text.trim();
  if (!raw) throw new AppError("VALIDATION", "Paste a template pack or choose a pack file first");
  if (raw.length > MAX_PACK_CHARS) throw new AppError("VALIDATION", "That file is too big to be a template pack");
  let obj: unknown;
  try { obj = JSON.parse(raw); } catch { throw new AppError("VALIDATION", "That is not a template pack (it could not be read as JSON)"); }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new AppError("VALIDATION", "That is not a template pack");
  const o = obj as Record<string, unknown>;
  if (o.format !== PACK_FORMAT) throw new AppError("VALIDATION", "That file is not a NovaVault template pack");
  if (o.version !== PACK_VERSION) throw new AppError("VALIDATION", `This pack is version ${String(o.version)}, but this site only understands version ${PACK_VERSION}. Update the site or ask for an older pack.`);
  const tpl = o.template;
  if (!tpl || typeof tpl !== "object") throw new AppError("VALIDATION", "The pack has no template inside");
  const template = checkTemplateFields(tpl as Record<string, unknown>);
  const pack: Pack = { format: PACK_FORMAT, version: PACK_VERSION, template };
  if (o.theme !== undefined && o.theme !== null) {
    const th = o.theme as Record<string, unknown>;
    if (typeof th !== "object") throw new AppError("VALIDATION", "The theme in the pack is not valid");
    const c = (th.colors ?? {}) as Record<string, unknown>;
    const colors: Partial<ThemeColors> = {};
    for (const k of COLOR_KEYS) {
      const v = normHex(c[k]);
      if (!v) throw new AppError("VALIDATION", `The theme colour "${k}" in the pack must look like #1a2b3c`);
      colors[k] = v;
    }
    const fx = String(th.fx ?? "none") as Fx;
    if (!FX_NAMES.includes(fx)) throw new AppError("VALIDATION", "The pack uses an animation this site does not have");
    const name = typeof th.name === "string" ? th.name.replace(/\s+/g, " ").trim().slice(0, 24) : "";
    pack.theme = { name: name || template.label.slice(0, 24), colors: colors as ThemeColors, fx, fx1: normHex(th.fx1) ?? colors.accent!, fx2: normHex(th.fx2) ?? colors.text! };
  }
  return pack;
}

/** Installs a pack: its theme becomes one of the site's own themes (nothing existing is overwritten), and the template shows up in Appearance. Installing the same pack again updates it. */
export async function installPack(db: Db, text: string, actor: Actor): Promise<{ template: SiteTemplate; theme: CustomTheme | null }> {
  const pack = parsePack(text);
  const base = slugify(pack.template.label);
  // same pack installed again = update it; a different template that already has this id is never overwritten
  const existing = await listCustomTemplates(db);
  let tslug = base;
  for (let n = 2; ; n++) {
    const found = existing.find((t) => t.id === `t-${tslug}`);
    const wanted = JSON.stringify(pack.template);
    if (!found || JSON.stringify({ label: found.label, about: found.about, siteName: found.siteName, eyebrow: found.eyebrow, words: found.words, tagline: found.tagline, coin: found.coin, primary: found.primary, secondary: found.secondary, steps: found.steps }) === wanted) break;
    if (n > 40) throw new AppError("VALIDATION", "Too many templates with this name already");
    tslug = `${base.slice(0, 18)}-${n}`;
  }
  let themeId = "dark";
  let theme: CustomTheme | null = null;
  if (pack.theme) {
    const themes = await listCustomThemes(db);
    const same = (t: CustomTheme) => t.fx === pack.theme!.fx && t.fx1 === pack.theme!.fx1 && t.fx2 === pack.theme!.fx2 && COLOR_KEYS.every((k) => t.colors[k] === pack.theme!.colors[k]);
    // reuse a theme with the same name and look (re-install); otherwise find a free id so an admin's own theme is never replaced
    let slug = base, n = 1;
    for (;;) {
      const found = themes.find((t) => t.id === `c-${slug}`);
      if (!found || (same(found) && found.name === pack.theme.name)) break;
      n += 1; slug = `${base.slice(0, 18)}-${n}`;
      if (n > 40) throw new AppError("VALIDATION", "Too many themes with this name already");
    }
    theme = await saveCustomTheme(db, { slug, name: pack.theme.name, colors: { ...pack.theme.colors }, fx: pack.theme.fx, fx1: pack.theme.fx1, fx2: pack.theme.fx2 }, actor);
    themeId = theme.id;
  }
  const template = await saveCustomTemplate(db, tslug, pack.template, themeId, actor);
  await db.$transaction(async (tx) => { await writeAudit(tx, { ...actor, action: "template.install", details: { id: template.id, theme: themeId } }); });
  return { template, theme };
}
