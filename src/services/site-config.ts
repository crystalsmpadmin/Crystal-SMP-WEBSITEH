import type { Db, DbOrTx } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { getSetting, setSetting } from "./settings.ts";
import { NAV_KEYS } from "./branding.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };

/** Keys of the built-in menu entries, in their default order. */
export const MENU_KEYS = ["shop", "vote", "events", "news", "profiles", "profile-shop"] as const;
export type MenuKey = (typeof MENU_KEYS)[number];
export const MENU_DEFAULTS: Record<MenuKey, { label: string; href: string }> = {
  shop: { label: "Shop", href: "/shop" }, vote: { label: "Vote", href: "/vote" }, events: { label: "Events", href: "/events" },
  news: { label: "News", href: "/news" }, profiles: { label: "Profiles", href: "/profiles" }, "profile-shop": { label: "Profile shop", href: "/profile-shop" },
};

// ---------------------------------------------------------------- general
export interface SiteGeneral { maintenance: boolean; maintenanceMessage: string; registrationOpen: boolean; registrationClosedMessage: string }
export const GENERAL_DEFAULTS: SiteGeneral = { maintenance: false, maintenanceMessage: "", registrationOpen: true, registrationClosedMessage: "" };
export const MAINTENANCE_FALLBACK = "We are doing maintenance. Please come back soon.";
export const REGISTRATION_CLOSED_FALLBACK = "Registration is closed right now.";

// ---------------------------------------------------------------- home
export interface SiteHome {
  eyebrow: string; title: string; tagline: string; primaryLabel: string; secondaryLabel: string;   // empty = what the chosen template says
  welcome: string;                                                                               // extra text card under the top part (empty = none)
  howTitle: string;
  showEventBanner: boolean; showServerStatus: boolean; showHowItWorks: boolean; showTopHolders: boolean;
  topCount: number;
}
export const HOME_DEFAULTS: SiteHome = {
  eyebrow: "", title: "", tagline: "", primaryLabel: "", secondaryLabel: "", welcome: "", howTitle: "",
  showEventBanner: true, showServerStatus: true, showHowItWorks: true, showTopHolders: true, topCount: 10,
};

// ---------------------------------------------------------------- menu
export interface SiteMenu { labels: Partial<Record<MenuKey, string>>; order: MenuKey[] }
export const MENU_CONFIG_DEFAULTS: SiteMenu = { labels: {}, order: [...MENU_KEYS] };

// ---------------------------------------------------------------- page texts
export const TEXT_FIELDS = [
  { key: "shopTitle", page: "Shop", label: "Heading", def: "Shop", max: 60, multi: false },
  { key: "shopIntro", page: "Shop", label: "Text under the heading", def: "", max: 500, multi: true },
  { key: "voteTitle", page: "Vote", label: "Heading", def: "Vote for the server", max: 60, multi: false },
  { key: "voteIntro", page: "Vote", label: "Text under the heading", def: "", max: 500, multi: true },
  { key: "eventsTitle", page: "Events", label: "Heading", def: "Events", max: 60, multi: false },
  { key: "eventsIntro", page: "Events", label: "Text under the heading", def: "", max: 500, multi: true },
  { key: "newsTitle", page: "News", label: "Heading", def: "News and changes", max: 60, multi: false },
  { key: "newsIntro", page: "News", label: "Text under the heading", def: "", max: 500, multi: true },
  { key: "profilesTitle", page: "Profiles", label: "Heading", def: "Profiles", max: 60, multi: false },
  { key: "profilesIntro", page: "Profiles", label: "Text under the heading", def: "", max: 500, multi: true },
  { key: "loginTitle", page: "Sign in", label: "Heading", def: "Sign in", max: 60, multi: false },
  { key: "loginIntro", page: "Sign in", label: "Text under the heading", def: "", max: 500, multi: true },
  { key: "registerTitle", page: "Register", label: "Heading", def: "Create your account", max: 60, multi: false },
  { key: "registerIntro", page: "Register", label: "Text under the heading", def: "", max: 500, multi: true },
] as const;
export type TextKey = (typeof TEXT_FIELDS)[number]["key"];
export type SiteTexts = Record<TextKey, string>;
const TEXT_DEFAULTS = Object.fromEntries(TEXT_FIELDS.map((f) => [f.key, f.def])) as SiteTexts;

// ---------------------------------------------------------------- storage
const K = { general: "site.general", home: "site.home", menu: "site.menu", texts: "site.texts", hiddenNav: "brand.hidden_nav" } as const;

function parseObj(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}; } catch { return {}; }
}
const str = (v: unknown, def: string, max: number) => (typeof v === "string" ? v.slice(0, max) : def);
const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);

export function readGeneral(raw: string | null): SiteGeneral {
  const o = parseObj(raw), D = GENERAL_DEFAULTS;
  return { maintenance: bool(o.maintenance, D.maintenance), maintenanceMessage: str(o.maintenanceMessage, "", 300), registrationOpen: bool(o.registrationOpen, D.registrationOpen), registrationClosedMessage: str(o.registrationClosedMessage, "", 300) };
}
export function readHome(raw: string | null): SiteHome {
  const o = parseObj(raw), D = HOME_DEFAULTS;
  const n = typeof o.topCount === "number" && Number.isInteger(o.topCount) ? Math.max(3, Math.min(25, o.topCount)) : D.topCount;
  return {
    eyebrow: str(o.eyebrow, "", 60), title: str(o.title, "", 40), tagline: str(o.tagline, "", 300), primaryLabel: str(o.primaryLabel, "", 30), secondaryLabel: str(o.secondaryLabel, "", 30),
    welcome: str(o.welcome, "", 600), howTitle: str(o.howTitle, "", 60),
    showEventBanner: bool(o.showEventBanner, true), showServerStatus: bool(o.showServerStatus, true), showHowItWorks: bool(o.showHowItWorks, true), showTopHolders: bool(o.showTopHolders, true), topCount: n,
  };
}
export function readMenu(raw: string | null): SiteMenu {
  const o = parseObj(raw);
  const labels: Partial<Record<MenuKey, string>> = {};
  const l = o.labels && typeof o.labels === "object" ? (o.labels as Record<string, unknown>) : {};
  for (const k of MENU_KEYS) { const v = l[k]; if (typeof v === "string" && v.trim() && v.length <= 24) labels[k] = v.trim(); }
  const seen: MenuKey[] = [];
  if (Array.isArray(o.order)) for (const k of o.order) if ((MENU_KEYS as readonly string[]).includes(k as string) && !seen.includes(k as MenuKey)) seen.push(k as MenuKey);
  for (const k of MENU_KEYS) if (!seen.includes(k)) seen.push(k);   // a key that was never saved goes last, in its default place
  return { labels, order: seen };
}
export function readTexts(raw: string | null): SiteTexts {
  const o = parseObj(raw);
  const out = { ...TEXT_DEFAULTS };
  for (const f of TEXT_FIELDS) { const v = o[f.key]; if (typeof v === "string" && v.trim()) out[f.key] = v.slice(0, f.max); }
  return out;
}

export interface SiteConfig { general: SiteGeneral; home: SiteHome; menu: SiteMenu; texts: SiteTexts; hiddenNav: string[] }

/** Everything in one query. Never throws on bad stored data: it falls back to the defaults. */
export async function getSiteConfig(db: DbOrTx): Promise<SiteConfig> {
  const rows = await db.setting.findMany({ where: { key: { in: Object.values(K) } } });
  const m = new Map(rows.map((r) => [r.key, r.value] as const));
  const hidden = (m.get(K.hiddenNav) ?? "").split(",").filter((x) => (NAV_KEYS as readonly string[]).includes(x));
  return { general: readGeneral(m.get(K.general) ?? null), home: readHome(m.get(K.home) ?? null), menu: readMenu(m.get(K.menu) ?? null), texts: readTexts(m.get(K.texts) ?? null), hiddenNav: hidden };
}
export async function getSiteTexts(db: DbOrTx): Promise<SiteTexts> { return readTexts(await getSetting(db, K.texts).catch(() => null)); }
export async function getSiteGeneral(db: DbOrTx): Promise<SiteGeneral> { return readGeneral(await getSetting(db, K.general)); }

// ---------------------------------------------------------------- saving
const line = (v: string, what: string, max: number) => {
  const s = v.replace(/\r?\n/g, " ").trim();
  if (s.length > max) throw new AppError("VALIDATION", `${what}: at most ${max} characters`);
  return s;
};
const para = (v: string, what: string, max: number) => {
  const s = v.replace(/\r\n/g, "\n").trim();
  if (s.length > max) throw new AppError("VALIDATION", `${what}: at most ${max} characters`);
  return s;
};

export async function saveGeneral(db: Db, p: SiteGeneral, actor: Actor): Promise<SiteGeneral> {
  const v: SiteGeneral = { maintenance: !!p.maintenance, maintenanceMessage: para(p.maintenanceMessage, "Maintenance message", 300), registrationOpen: !!p.registrationOpen, registrationClosedMessage: para(p.registrationClosedMessage, "Registration closed message", 300) };
  await db.$transaction(async (tx) => {
    await setSetting(tx, K.general, JSON.stringify(v));
    await writeAudit(tx, { ...actor, action: "site.general.save", details: { maintenance: v.maintenance, registrationOpen: v.registrationOpen } });
  });
  return v;
}

export async function saveHome(db: Db, p: SiteHome, actor: Actor): Promise<SiteHome> {
  const title = line(p.title, "Big title", 40);
  if (title && title.split(/\s+/).length > 3) throw new AppError("VALIDATION", "Big title: at most 3 words (the last one shimmers)");
  const top = Number(p.topCount);
  if (!Number.isInteger(top) || top < 3 || top > 25) throw new AppError("VALIDATION", "Top list size: a whole number from 3 to 25");
  const v: SiteHome = {
    eyebrow: line(p.eyebrow, "Small line above the title", 60), title, tagline: line(p.tagline, "Tagline", 300),
    primaryLabel: line(p.primaryLabel, "Main button", 30), secondaryLabel: line(p.secondaryLabel, "Second button", 30),
    welcome: para(p.welcome, "Welcome text", 600), howTitle: line(p.howTitle, "\"How it works\" heading", 60),
    showEventBanner: !!p.showEventBanner, showServerStatus: !!p.showServerStatus, showHowItWorks: !!p.showHowItWorks, showTopHolders: !!p.showTopHolders, topCount: top,
  };
  await db.$transaction(async (tx) => {
    await setSetting(tx, K.home, JSON.stringify(v));
    await writeAudit(tx, { ...actor, action: "site.home.save", details: { topCount: top } });
  });
  return v;
}

/** labels: new menu words (empty = default). order: the position number of each entry. hidden: entries to hide. */
export async function saveMenu(db: Db, p: { labels: Partial<Record<MenuKey, string>>; position: Partial<Record<MenuKey, number>>; hidden: string[] }, actor: Actor): Promise<SiteMenu> {
  const labels: Partial<Record<MenuKey, string>> = {};
  for (const k of MENU_KEYS) {
    const s = (p.labels[k] ?? "").replace(/\r?\n/g, " ").trim();
    if (s.length > 24) throw new AppError("VALIDATION", `Menu word for ${MENU_DEFAULTS[k].label}: at most 24 characters`);
    if (s && s !== MENU_DEFAULTS[k].label) labels[k] = s;
  }
  const order = [...MENU_KEYS].map((k, i) => ({ k, i, n: Number.isFinite(p.position[k]) ? Number(p.position[k]) : i + 1 }))
    .sort((a, b) => a.n - b.n || a.i - b.i).map((x) => x.k);
  const hidden = p.hidden.filter((x) => (NAV_KEYS as readonly string[]).includes(x));
  const v: SiteMenu = { labels, order };
  await db.$transaction(async (tx) => {
    await setSetting(tx, K.menu, JSON.stringify(v));
    await setSetting(tx, K.hiddenNav, hidden.join(","));
    await writeAudit(tx, { ...actor, action: "site.menu.save", details: { hidden } });
  });
  return v;
}

export async function saveTexts(db: Db, p: Partial<Record<TextKey, string>>, actor: Actor): Promise<SiteTexts> {
  const stored: Record<string, string> = {};
  for (const f of TEXT_FIELDS) {
    const raw = p[f.key] ?? "";
    const s = f.multi ? para(raw, `${f.page}: ${f.label}`, f.max) : line(raw, `${f.page}: ${f.label}`, f.max);
    if (s && s !== f.def) stored[f.key] = s;
  }
  await db.$transaction(async (tx) => {
    await setSetting(tx, K.texts, JSON.stringify(stored));
    await writeAudit(tx, { ...actor, action: "site.texts.save", details: { changed: Object.keys(stored).length } });
  });
  return readTexts(JSON.stringify(stored));
}

// ---------------------------------------------------------------- the menu the layout draws
export interface MenuItem { key: string; label: string; href: string; external: boolean }
export interface PageLink { slug: string; title: string; sortOrder: number }

/** Built-in entries (in the admin's order, minus hidden ones), then pages marked "in menu". Pure, so it is tested without a browser. */
export function buildMenu(menu: SiteMenu, hiddenNav: string[], pages: PageLink[]): MenuItem[] {
  const hide = (k: MenuKey) => hiddenNav.includes(k) || (k === "profile-shop" && hiddenNav.includes("profiles"));
  const items: MenuItem[] = menu.order.filter((k) => !hide(k)).map((k) => ({ key: k, label: menu.labels[k] ?? MENU_DEFAULTS[k].label, href: MENU_DEFAULTS[k].href, external: false }));
  for (const p of [...pages].sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))) items.push({ key: `page:${p.slug}`, label: p.title.length > 24 ? p.title.slice(0, 23) + "…" : p.title, href: `/p/${p.slug}`, external: false });
  return items;
}

// ---------------------------------------------------------------- pages the admin wrote
export const PAGE_BODY_MAX = 40_000;
const PAGE_SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
export interface SitePageView { id: string; slug: string; title: string; body: string; published: boolean; inMenu: boolean; sortOrder: number; updatedAt: Date }
const view = (r: { id: string; slug: string; title: string; body: string; published: boolean; inMenu: boolean; sortOrder: number; updatedAt: Date }): SitePageView => ({ id: r.id, slug: r.slug, title: r.title, body: r.body, published: r.published, inMenu: r.inMenu, sortOrder: r.sortOrder, updatedAt: r.updatedAt });

export async function listSitePages(db: DbOrTx): Promise<SitePageView[]> { return (await db.sitePage.findMany({ orderBy: [{ sortOrder: "asc" }, { title: "asc" }] })).map(view); }
export async function getSitePage(db: DbOrTx, id: string): Promise<SitePageView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const r = await db.sitePage.findUnique({ where: { id } }); return r ? view(r) : null;
}
/** Only published pages; this is what visitors may see. */
export async function getPublishedPage(db: DbOrTx, slug: string): Promise<SitePageView | null> {
  if (!PAGE_SLUG.test(slug)) return null;
  const r = await db.sitePage.findUnique({ where: { slug } });
  return r && r.published ? view(r) : null;
}
/** Any page, drafts too. For admins previewing; never use it for visitors. */
export async function getPageBySlug(db: DbOrTx, slug: string): Promise<SitePageView | null> {
  if (!PAGE_SLUG.test(slug)) return null;
  const r = await db.sitePage.findUnique({ where: { slug } }); return r ? view(r) : null;
}
export async function menuPages(db: DbOrTx): Promise<PageLink[]> {
  return (await db.sitePage.findMany({ where: { published: true, inMenu: true }, select: { slug: true, title: true, sortOrder: true } }));
}

export async function saveSitePage(db: Db, p: { id?: string; slug: string; title: string; body: string; published: boolean; inMenu: boolean; sortOrder: number }, actor: Actor): Promise<SitePageView> {
  const slug = p.slug.trim().toLowerCase();
  if (!PAGE_SLUG.test(slug)) throw new AppError("VALIDATION", "The page address can be 1 to 40 small letters, digits or -, for example server-rules");
  const title = p.title.replace(/\r?\n/g, " ").trim();
  if (!title || title.length > 80) throw new AppError("VALIDATION", "The title must be 1 to 80 characters");
  const body = p.body.replace(/\r\n/g, "\n");
  if (!body.trim()) throw new AppError("VALIDATION", "The page is empty");
  if (body.length > PAGE_BODY_MAX) throw new AppError("VALIDATION", `The page can be at most ${PAGE_BODY_MAX} characters`);
  const sortOrder = Number.isInteger(p.sortOrder) ? Math.max(-999, Math.min(999, p.sortOrder)) : 0;
  return db.$transaction(async (tx) => {
    const clash = await tx.sitePage.findUnique({ where: { slug } });
    if (clash && clash.id !== p.id) throw new AppError("VALIDATION", `There already is a page at /p/${slug}`);
    const data = { slug, title, body, published: !!p.published, inMenu: !!p.inMenu, sortOrder };
    let r;
    if (p.id) {
      if (!(await tx.sitePage.findUnique({ where: { id: p.id } }))) throw new AppError("NOT_FOUND", "No such page");
      r = await tx.sitePage.update({ where: { id: p.id }, data });
    } else r = await tx.sitePage.create({ data });
    await writeAudit(tx, { ...actor, action: "site.page.save", targetType: "site_page", targetId: r.id, details: { slug, published: r.published, inMenu: r.inMenu } });
    return view(r);
  });
}

export async function deleteSitePage(db: Db, id: string, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => {
    const r = /^[0-9a-f-]{36}$/i.test(id) ? await tx.sitePage.findUnique({ where: { id } }) : null;
    if (!r) throw new AppError("NOT_FOUND", "No such page");
    await tx.sitePage.delete({ where: { id: r.id } });
    await writeAudit(tx, { ...actor, action: "site.page.delete", targetType: "site_page", targetId: r.id, details: { slug: r.slug } });
  });
}
