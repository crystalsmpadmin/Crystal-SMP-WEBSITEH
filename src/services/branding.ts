import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { getSetting, setSetting } from "./settings.ts";

/** Everything a server owner may want to rename or hide, so the site can be handed to other servers as it is. */
export interface Branding {
  currencyOne: string;     // "token"
  currencyMany: string;    // "tokens"
  description: string;     // page description for search engines and link previews
  footer: string;          // plain text under every page (empty = none)
  poweredBy: boolean;      // small "Powered by NovaVault" line
  serverName: string;      // the Minecraft server's own name, for wording like "Join {server}"
  hiddenNav: string[];     // menu items to hide: shop, vote, events, news, profiles
  links: { label: string; url: string }[];   // extra menu links (https only)
}

export const NAV_KEYS = ["shop", "vote", "events", "news", "profiles", "profile-shop"] as const;
export const MAX_LINKS = 6;

export const BRANDING_DEFAULTS: Branding = {
  currencyOne: "token", currencyMany: "tokens", description: "Earn tokens by playing. Spend them in the shop.", footer: "",
  poweredBy: true, serverName: "", hiddenNav: [], links: [],
};

const K = { one: "brand.currency_one", many: "brand.currency_many", desc: "brand.description", footer: "brand.footer", powered: "brand.powered_by", server: "brand.server_name", hidden: "brand.hidden_nav", links: "brand.links" } as const;

/** "Label | https://link" per line. Anything that is not an https link is refused, never silently kept. */
export function parseLinks(text: string): { label: string; url: string }[] {
  const out: { label: string; url: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const i = line.indexOf("|");
    const label = (i < 0 ? "" : line.slice(0, i)).trim();
    const url = (i < 0 ? line : line.slice(i + 1)).trim();
    if (!label || label.length > 24) throw new AppError("VALIDATION", `Link "${line.slice(0, 40)}": write it as  Label | https://address  (label up to 24 characters)`);
    let u: URL;
    try { u = new URL(url); } catch { throw new AppError("VALIDATION", `Link "${label}" is not a valid address`); }
    if (u.protocol !== "https:" || url.length > 300) throw new AppError("VALIDATION", `Link "${label}" must start with https://`);
    out.push({ label, url: u.toString() });
  }
  if (out.length > MAX_LINKS) throw new AppError("VALIDATION", `At most ${MAX_LINKS} extra links`);
  return out;
}

const word = (v: string, what: string) => {
  const s = v.trim();
  if (!/^[\p{L}\p{N} '’-]{1,24}$/u.test(s)) throw new AppError("VALIDATION", `${what}: 1 to 24 letters or numbers`);
  return s;
};

export async function getBranding(db: Db): Promise<Branding> {
  const [one, many, desc, footer, powered, server, hidden, links] = await Promise.all(Object.values(K).map((k) => getSetting(db, k)));
  let ls: Branding["links"] = [];
  try { ls = JSON.parse(links || "[]"); if (!Array.isArray(ls)) ls = []; } catch { ls = []; }
  const D = BRANDING_DEFAULTS;
  return {
    currencyOne: one || D.currencyOne, currencyMany: many || D.currencyMany, description: desc || D.description, footer: footer ?? "",
    poweredBy: powered !== "0", serverName: server ?? "",
    hiddenNav: (hidden ?? "").split(",").filter((x) => (NAV_KEYS as readonly string[]).includes(x)),
    links: ls.filter((l) => l && typeof l.label === "string" && typeof l.url === "string" && l.url.startsWith("https://")).slice(0, MAX_LINKS),
  };
}

export interface BrandingInput { currencyOne: string; currencyMany: string; description: string; footer: string; poweredBy: boolean; serverName: string; hiddenNav: string[]; linksText: string }

export async function setBranding(db: Db, p: BrandingInput, actor: { actorUserId?: string | null; actorLabel?: string | null }) {
  const one = word(p.currencyOne, "Currency name (one)"), many = word(p.currencyMany, "Currency name (many)");
  const description = p.description.trim(); if (description.length > 200) throw new AppError("VALIDATION", "Description: at most 200 characters");
  const footer = p.footer.trim(); if (footer.length > 200) throw new AppError("VALIDATION", "Footer: at most 200 characters");
  const serverName = p.serverName.trim(); if (serverName.length > 40) throw new AppError("VALIDATION", "Server name: at most 40 characters");
  const links = parseLinks(p.linksText);
  const hidden = p.hiddenNav.filter((x) => (NAV_KEYS as readonly string[]).includes(x));
  await db.$transaction(async (tx) => {
    await setSetting(tx, K.one, one); await setSetting(tx, K.many, many);
    await setSetting(tx, K.desc, description); await setSetting(tx, K.footer, footer);
    await setSetting(tx, K.powered, p.poweredBy ? "1" : "0"); await setSetting(tx, K.server, serverName);
    await setSetting(tx, K.hidden, hidden.join(",")); await setSetting(tx, K.links, JSON.stringify(links));
    await writeAudit(tx, { ...actor, action: "branding.update", details: { currency: many } });
  });
}

/** Word helpers: cur(b).n(1) = "1 token", cur(b).n(5) = "5 tokens". */
export function cur(b: Pick<Branding, "currencyOne" | "currencyMany">) {
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return { one: b.currencyOne, many: b.currencyMany, Many: cap(b.currencyMany), n: (x: number) => `${x} ${x === 1 ? b.currencyOne : b.currencyMany}` };
}
