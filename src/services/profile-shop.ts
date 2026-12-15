import type { Db, DbOrTx } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { applyLocked, lockBalance } from "./tokens.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };

export const ITEM_KINDS = ["BADGE", "NAME", "BANNER", "FRAME"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const KIND_LABEL: Record<ItemKind, string> = { BADGE: "Badges", NAME: "Name effects", BANNER: "Banner effects", FRAME: "Avatar frames" };
/** The only looks the site knows. An effect's "style" must be one of these for its kind; the CSS lives in globals.css (pe-name-*, pe-banner-*, pe-frame-*). */
export const STYLES: Record<Exclude<ItemKind, "BADGE">, readonly string[]> = {
  NAME: ["glow", "ice", "glitch", "rainbow", "neon", "gold", "fire"],
  BANNER: ["snow", "confetti", "sparkles", "waves", "embers", "matrix", "aurora"],
  FRAME: ["gold", "pulse", "neon", "rainbow", "fire"],
};
/** A player can show this many badges at once. One name effect, one banner effect, one frame. */
export const MAX_SHOWN_BADGES = 6;

export interface ItemView { id: string; kind: ItemKind; slug: string; name: string; description: string; icon: string | null; color: string | null; style: string | null; price: number; enabled: boolean; sortOrder: number }
export interface ShopItem extends ItemView { owned: boolean; equipped: boolean }
export interface ProfileLook { badges: ItemView[]; name: string | null; banner: string | null; frame: string | null }

const toView = (r: { id: string; kind: string; slug: string; name: string; description: string; icon: string | null; color: string | null; style: string | null; price: number; enabled: boolean; sortOrder: number }): ItemView => ({
  id: r.id, kind: r.kind as ItemKind, slug: r.slug, name: r.name, description: r.description, icon: r.icon, color: r.color, style: r.style, price: r.price, enabled: r.enabled, sortOrder: r.sortOrder,
});

/** The shop as one player sees it. Disabled items are hidden, unless the player already owns them. */
export async function listShop(db: DbOrTx, userId: string | null): Promise<ShopItem[]> {
  const items = await db.profileItem.findMany({ orderBy: [{ sortOrder: "asc" }, { price: "asc" }, { name: "asc" }] });
  const mine = userId ? new Map((await db.userProfileItem.findMany({ where: { userId } })).map((o) => [o.itemId, o])) : new Map();
  return items.filter((i) => i.enabled || mine.has(i.id)).map((i) => ({ ...toView(i), owned: mine.has(i.id), equipped: !!mine.get(i.id)?.equipped }));
}

export async function listAllItems(db: DbOrTx): Promise<(ItemView & { owners: number })[]> {
  const rows = await db.profileItem.findMany({ orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { owners: true } } } });
  return rows.map((r) => ({ ...toView(r), owners: r._count.owners }));
}

/** Equipped items of one player, ready to draw. */
export async function lookOf(db: DbOrTx, userId: string): Promise<ProfileLook> {
  const rows = await db.userProfileItem.findMany({ where: { userId, equipped: true }, include: { item: true }, orderBy: { boughtAt: "asc" } });
  return lookFromRows(rows.map((r) => r.item));
}
const lookFromRows = (items: { id: string; kind: string; slug: string; name: string; description: string; icon: string | null; color: string | null; style: string | null; price: number; enabled: boolean; sortOrder: number }[]): ProfileLook => {
  const pick = (k: ItemKind) => items.find((i) => i.kind === k)?.style ?? null;
  return { badges: items.filter((i) => i.kind === "BADGE").map(toView).slice(0, MAX_SHOWN_BADGES), name: pick("NAME"), banner: pick("BANNER"), frame: pick("FRAME") };
};

/** Name effect + first badges for many players (profile list). */
export async function looksFor(db: DbOrTx, userIds: string[]): Promise<Map<string, ProfileLook>> {
  const out = new Map<string, ProfileLook>();
  if (userIds.length === 0) return out;
  const rows = await db.userProfileItem.findMany({ where: { userId: { in: userIds }, equipped: true }, include: { item: true }, orderBy: { boughtAt: "asc" } });
  for (const id of userIds) out.set(id, lookFromRows(rows.filter((r) => r.userId === id).map((r) => r.item)));
  return out;
}

export async function buyItem(db: Db, p: { userId: string; itemId: string }): Promise<{ item: ItemView; balance: number; replayed: boolean }> {
  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: p.userId }, include: { minecraftAccount: true } });
    if (!user || user.status !== "ACTIVE") throw new AppError("FORBIDDEN", "Your account can not buy this right now");
    const acct = user.minecraftAccount;
    if (!acct) throw new AppError("ACCOUNT_NOT_LINKED", "Link your Minecraft account first");
    const balance = await lockBalance(tx, acct.id);
    const item = await tx.profileItem.findUnique({ where: { id: p.itemId } });
    if (!item) throw new AppError("NOT_FOUND", "That item does not exist");
    const owned = await tx.userProfileItem.findUnique({ where: { userId_itemId: { userId: p.userId, itemId: item.id } } });
    if (owned) return { item: toView(item), balance, replayed: true };   // already yours: nothing is charged twice
    if (!item.enabled) throw new AppError("INVALID_STATE", "That item is not for sale right now");
    // The price is read here, from the database. The browser only says which item.
    const r = await applyLocked(tx, { mcAccountId: acct.id, amount: -item.price, type: "PROFILE_SHOP", idempotencyKey: `pshop:${p.userId}:${item.id}`, reason: `Profile shop: ${item.name}`.slice(0, 255), actorUserId: p.userId }, balance);
    const shown = await tx.userProfileItem.count({ where: { userId: p.userId, equipped: true, item: { kind: item.kind } } });
    const equipNow = item.kind === "BADGE" ? shown < MAX_SHOWN_BADGES : shown === 0;   // the first of a kind is put on right away
    await tx.userProfileItem.create({ data: { userId: p.userId, itemId: item.id, pricePaid: item.price, equipped: equipNow } });
    return { item: toView(item), balance: r.balance, replayed: false };
  });
}

/** Put an owned item on (on = true) or take it off. One name effect, one banner and one frame at a time; up to 6 badges. */
export async function setEquipped(db: Db, p: { userId: string; itemId: string; on: boolean }): Promise<{ item: ItemView; on: boolean }> {
  return db.$transaction(async (tx) => {
    const own = await tx.userProfileItem.findUnique({ where: { userId_itemId: { userId: p.userId, itemId: p.itemId } }, include: { item: true } });
    if (!own) throw new AppError("NOT_FOUND", "You do not own that item");
    if (p.on && own.item.kind === "BADGE") {
      const shown = await tx.userProfileItem.count({ where: { userId: p.userId, equipped: true, item: { kind: "BADGE" }, NOT: { itemId: p.itemId } } });
      if (shown >= MAX_SHOWN_BADGES) throw new AppError("INVALID_STATE", `You can show ${MAX_SHOWN_BADGES} badges at once. Take one off first.`);
    }
    if (p.on && own.item.kind !== "BADGE") await tx.userProfileItem.updateMany({ where: { userId: p.userId, equipped: true, item: { kind: own.item.kind }, NOT: { itemId: p.itemId } }, data: { equipped: false } });
    await tx.userProfileItem.update({ where: { userId_itemId: { userId: p.userId, itemId: p.itemId } }, data: { equipped: p.on } });
    return { item: toView(own.item), on: p.on };
  });
}

// ------------------------------------------------------------------------------------------------------------- admin
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

export async function saveItem(db: Db, p: { slug: string; kind: string; name: string; description: string; icon: string; color: string; style: string; price: number; enabled: boolean; sortOrder: number }, actor: Actor): Promise<ItemView> {
  const slug = p.slug.trim().toLowerCase();
  if (!SLUG.test(slug)) throw new AppError("VALIDATION", "The id can be 1 to 40 small letters, digits or -");
  const kind = p.kind as ItemKind;
  if (!ITEM_KINDS.includes(kind)) throw new AppError("VALIDATION", "Unknown kind");
  const name = p.name.trim();
  if (!name || name.length > 48) throw new AppError("VALIDATION", "The name must be 1 to 48 characters");
  const description = p.description.trim();
  if (description.length > 160) throw new AppError("VALIDATION", "The description can be at most 160 characters");
  if (!Number.isInteger(p.price) || p.price < 0 || p.price > 1_000_000) throw new AppError("VALIDATION", "The price must be a whole number from 0 to 1000000");
  if (!Number.isInteger(p.sortOrder) || p.sortOrder < -10000 || p.sortOrder > 10000) throw new AppError("VALIDATION", "Order must be a whole number");
  let icon: string | null = null, color: string | null = null, style: string | null = null;
  if (kind === "BADGE") {
    icon = p.icon.trim();
    if (!icon || [...icon].length > 4) throw new AppError("VALIDATION", "A badge needs a short symbol (one to four characters, an emoji works well)");
    color = p.color.trim() || "#a1a1aa";
    if (!COLOR.test(color)) throw new AppError("VALIDATION", "The colour must look like #22c55e");
  } else {
    style = p.style.trim();
    if (!STYLES[kind].includes(style)) throw new AppError("VALIDATION", `Pick one of the looks: ${STYLES[kind].join(", ")}`);
  }
  return db.$transaction(async (tx) => {
    const before = await tx.profileItem.findUnique({ where: { slug } });
    if (before && before.kind !== kind) throw new AppError("INVALID_STATE", "An existing item can not change its kind. Make a new one instead.");
    const data = { kind, name, description, icon, color, style, price: p.price, enabled: p.enabled, sortOrder: p.sortOrder };
    const r = await tx.profileItem.upsert({ where: { slug }, create: { slug, ...data }, update: data });
    await writeAudit(tx, { ...actor, action: "profileitem.save", targetType: "profile_item", targetId: r.id, details: { slug, kind, price: p.price, enabled: p.enabled } });
    return toView(r);
  });
}

/** Only an item nobody owns can be deleted. Otherwise switch it off (it stays with the people who bought it). */
export async function deleteItem(db: Db, slug: string, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => {
    const r = await tx.profileItem.findUnique({ where: { slug: slug.trim().toLowerCase() }, include: { _count: { select: { owners: true } } } });
    if (!r) throw new AppError("NOT_FOUND", "No such item");
    if (r._count.owners > 0) throw new AppError("INVALID_STATE", `${r._count.owners} player(s) own this. Switch it off instead of deleting it.`);
    await tx.profileItem.delete({ where: { id: r.id } });
    await writeAudit(tx, { ...actor, action: "profileitem.delete", targetType: "profile_item", targetId: r.id, details: { slug: r.slug } });
  });
}
