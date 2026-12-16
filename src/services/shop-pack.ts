import type { Db } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { saveCategory, saveProduct, listShopForAdmin } from "./catalog-admin.ts";

/**
 * Shop packs: the store (categories and items) as one JSON file you can export, edit, check and import on another site.
 * Plain data only. Pictures are not included. SAFETY: an item that runs console commands is always imported switched OFF,
 * because a pack someone else wrote could contain any command; the admin reads them on Admin > Shop and switches them on.
 */
export const SHOP_PACK_FORMAT = "novavault-shop";
export const SHOP_PACK_VERSION = 1;
export const MAX_SHOP_PACK_CHARS = 120_000;
const MAX_CATEGORIES = 30, MAX_ITEMS = 300;

export interface PackItem {
  name: string; description: string; price: number; type: string; iconMaterial: string; lore: string[]; commands: string[];
  stockLimit: number | null; perPlayerLimit: number | null; sortOrder: number; enabled: boolean; rankName: string | null; eventSlug: string | null;
}
export interface PackCategory { name: string; description: string; iconMaterial: string; sortOrder: number; enabled: boolean; items: PackItem[] }
export interface ShopPack { format: typeof SHOP_PACK_FORMAT; version: number; categories: PackCategory[] }

export async function buildShopPack(db: Db): Promise<ShopPack> {
  const cats = await listShopForAdmin(db);
  return {
    format: SHOP_PACK_FORMAT, version: SHOP_PACK_VERSION,
    categories: cats.map((c) => ({
      name: c.name, description: c.description ?? "", iconMaterial: c.iconMaterial, sortOrder: c.sortOrder, enabled: c.enabled,
      items: c.products.map((p) => ({
        name: p.name, description: p.description, price: p.price, type: p.type, iconMaterial: p.iconMaterial, lore: p.lore, commands: p.commands,
        stockLimit: p.stockLimit, perPlayerLimit: p.perPlayerLimit, sortOrder: p.sortOrder, enabled: p.enabled, rankName: p.rankName, eventSlug: p.event?.slug ?? null,
      })),
    })),
  };
}
export const shopPackToText = (p: ShopPack): string => JSON.stringify(p, null, 2);

/** A small starting file for people who want to write a pack by hand. */
export const SHOP_PACK_EXAMPLE: ShopPack = {
  format: SHOP_PACK_FORMAT, version: SHOP_PACK_VERSION,
  categories: [{
    name: "Kits", description: "Starter kits", iconMaterial: "CHEST", sortOrder: 0, enabled: true,
    items: [{ name: "Diamond kit", description: "5 diamonds", price: 20, type: "ITEM", iconMaterial: "DIAMOND", lore: ["<gray>Five shiny diamonds"], commands: ["give {player} diamond 5"],
      stockLimit: null, perPlayerLimit: 3, sortOrder: 0, enabled: true, rankName: null, eventSlug: null }],
  }],
};

const str = (v: unknown, what: string, max: number, required = false): string => {
  if (v === undefined || v === null) { if (required) throw new AppError("VALIDATION", `${what} is missing`); return ""; }
  if (typeof v !== "string") throw new AppError("VALIDATION", `${what} must be text`);
  if (required && !v.trim()) throw new AppError("VALIDATION", `${what} is empty`);
  if (v.length > max) throw new AppError("VALIDATION", `${what} is too long (max ${max})`);
  return v;
};
const whole = (v: unknown, what: string, min: number, max: number, def?: number): number => {
  if ((v === undefined || v === null) && def !== undefined) return def;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new AppError("VALIDATION", `${what} must be a whole number from ${min} to ${max}`);
  return v;
};
const optWhole = (v: unknown, what: string, min: number, max: number): number | null => (v === undefined || v === null ? null : whole(v, what, min, max));
const lines = (v: unknown, what: string, maxN: number, maxLen: number): string[] => {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > maxN) throw new AppError("VALIDATION", `${what} must be a list of at most ${maxN} lines`);
  return v.map((x, i) => str(x, `${what} line ${i + 1}`, maxLen, true));
};

/** Reads and strictly checks pack text. Throws a plain-English error saying exactly where the problem is. */
export function parseShopPack(text: string): ShopPack {
  const raw = text.trim();
  if (!raw) throw new AppError("VALIDATION", "Paste a shop pack or choose a file first");
  if (raw.length > MAX_SHOP_PACK_CHARS) throw new AppError("VALIDATION", "That is too big to be a shop pack");
  let obj: unknown;
  try { obj = JSON.parse(raw); } catch (e) { throw new AppError("VALIDATION", `That is not valid JSON: ${(e as Error).message.slice(0, 120)}`); }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new AppError("VALIDATION", "That is not a shop pack");
  const o = obj as Record<string, unknown>;
  if (o.format !== SHOP_PACK_FORMAT) throw new AppError("VALIDATION", `That is not a NovaVault shop pack (format must be "${SHOP_PACK_FORMAT}")`);
  if (o.version !== SHOP_PACK_VERSION) throw new AppError("VALIDATION", `This pack is version ${String(o.version)}; this site understands version ${SHOP_PACK_VERSION}`);
  if (!Array.isArray(o.categories) || o.categories.length === 0) throw new AppError("VALIDATION", "The pack has no categories");
  if (o.categories.length > MAX_CATEGORIES) throw new AppError("VALIDATION", `Too many categories (max ${MAX_CATEGORIES})`);
  let total = 0;
  const categories = o.categories.map((c, ci): PackCategory => {
    const where = `Category ${ci + 1}`;
    if (!c || typeof c !== "object") throw new AppError("VALIDATION", `${where} is not an object`);
    const k = c as Record<string, unknown>;
    const name = str(k.name, `${where} name`, 64, true);
    const items = Array.isArray(k.items) ? k.items : k.items === undefined ? [] : null;
    if (!items) throw new AppError("VALIDATION", `${where} (${name}): items must be a list`);
    total += items.length;
    if (total > MAX_ITEMS) throw new AppError("VALIDATION", `Too many items (max ${MAX_ITEMS})`);
    return {
      name, description: str(k.description, `${where} description`, 255), iconMaterial: str(k.iconMaterial ?? "CHEST", `${where} icon`, 64) || "CHEST",
      sortOrder: whole(k.sortOrder, `${where} sort order`, -10000, 10000, 0), enabled: k.enabled !== false,
      items: items.map((it, ii): PackItem => {
        const w = `${name} > item ${ii + 1}`;
        if (!it || typeof it !== "object") throw new AppError("VALIDATION", `${w} is not an object`);
        const i = it as Record<string, unknown>;
        const iname = str(i.name, `${w} name`, 64, true);
        const w2 = `${name} > ${iname}`;
        return {
          name: iname, description: str(i.description, `${w2} description`, 2000), price: whole(i.price, `${w2} price`, 0, 1_000_000_000),
          type: str(i.type ?? "ITEM", `${w2} type`, 20) || "ITEM", iconMaterial: str(i.iconMaterial ?? "PAPER", `${w2} icon`, 64) || "PAPER",
          lore: lines(i.lore, `${w2} lore`, 12, 120), commands: lines(i.commands, `${w2} commands`, 20, 256),
          stockLimit: optWhole(i.stockLimit, `${w2} stock`, 0, 1_000_000_000), perPlayerLimit: optWhole(i.perPlayerLimit, `${w2} per-player limit`, 1, 1_000_000),
          sortOrder: whole(i.sortOrder, `${w2} sort order`, -10000, 10000, 0), enabled: i.enabled !== false,
          rankName: i.rankName ? str(i.rankName, `${w2} rank`, 32) : null, eventSlug: i.eventSlug ? str(i.eventSlug, `${w2} event`, 64) : null,
        };
      }),
    };
  });
  return { format: SHOP_PACK_FORMAT, version: SHOP_PACK_VERSION, categories };
}

export interface ImportReport { categoriesNew: number; itemsNew: number; itemsSkipped: string[]; needReview: string[]; dryRun: boolean }

type Actor = { actorUserId?: string | null; actorLabel?: string | null };

/**
 * Adds the pack to the shop. Existing categories (same name) are reused and left as they are; an item whose name already exists
 * in that category is skipped, so importing the same file twice changes nothing. Items with commands arrive switched off.
 * dryRun = check and count only, nothing is written.
 */
export async function importShopPack(db: Db, text: string, actor: Actor, dryRun = false): Promise<ImportReport> {
  const pack = parseShopPack(text);
  const report: ImportReport = { categoriesNew: 0, itemsNew: 0, itemsSkipped: [], needReview: [], dryRun };
  const existing = await db.category.findMany({ include: { products: { where: { deletedAt: null }, select: { name: true } } } });
  const byName = new Map(existing.map((c) => [c.name.toLowerCase(), c]));
  for (const c of pack.categories) {
    const found = byName.get(c.name.toLowerCase());
    let categoryId = found?.id ?? "";
    if (!found) {
      report.categoriesNew++;
      if (!dryRun) categoryId = await saveCategory(db, { name: c.name, description: c.description, iconMaterial: c.iconMaterial, sortOrder: c.sortOrder, enabled: c.enabled }, actor);
    }
    const have = new Set((found?.products ?? []).map((p) => p.name.toLowerCase()));
    for (const it of c.items) {
      if (have.has(it.name.toLowerCase())) { report.itemsSkipped.push(`${c.name} > ${it.name}: already there`); continue; }
      have.add(it.name.toLowerCase());
      const risky = it.commands.length > 0;
      if (risky) report.needReview.push(`${c.name} > ${it.name}`);
      if (dryRun) { report.itemsNew++; continue; }
      try {
        await saveProduct(db, {
          categoryId, name: it.name, description: it.description, price: it.price, type: it.type, iconMaterial: it.iconMaterial, lore: it.lore.join("\n"),
          commands: it.commands.join("\n"), stockLimit: it.stockLimit, perPlayerLimit: it.perPlayerLimit, sortOrder: it.sortOrder,
          enabled: risky ? false : it.enabled, rankName: it.rankName ?? undefined, eventSlug: it.eventSlug ?? undefined,
        }, actor);
        report.itemsNew++;
      } catch (e) { report.itemsSkipped.push(`${c.name} > ${it.name}: ${e instanceof AppError ? e.message : "could not be saved"}`); }
    }
  }
  return report;
}
