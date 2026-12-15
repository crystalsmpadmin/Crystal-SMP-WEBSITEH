import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { makeLinkedUser } from "./helpers/users.ts";
import { changeTokens, getBalance } from "../src/services/tokens.ts";
import { MAX_SHOWN_BADGES, STYLES, buyItem, deleteItem, listShop, lookOf, looksFor, saveItem, setEquipped } from "../src/services/profile-shop.ts";
import { ACHIEVEMENTS, achievementsFor } from "../src/services/achievements.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };

async function player(tokens: number) {
  const u = await makeLinkedUser(t.prisma);
  const acct = await t.prisma.minecraftAccount.findUniqueOrThrow({ where: { userId: u.user.id } });
  if (tokens > 0) await changeTokens(t.prisma, { mcAccountId: acct.id, amount: tokens, type: "ADMIN_GIVE", idempotencyKey: `seed-${acct.id}` });
  return { userId: u.user.id, acctId: acct.id };
}
const bySlug = async (slug: string) => t.prisma.profileItem.findUniqueOrThrow({ where: { slug } });

describe("profile shop", () => {
  it("starts with a ready catalog: badges and the three effect kinds, all with known looks", async () => {
    const items = await t.prisma.profileItem.findMany();
    expect(items.length).toBeGreaterThanOrEqual(25);
    for (const k of ["BADGE", "NAME", "BANNER", "FRAME"]) expect(items.some((i) => i.kind === k)).toBe(true);
    for (const i of items.filter((x) => x.kind !== "BADGE")) expect(STYLES[i.kind as "NAME"]).toContain(i.style);
    for (const i of items.filter((x) => x.kind === "BADGE")) expect(i.icon && /^#[0-9a-f]{6}$/i.test(i.color ?? "")).toBeTruthy();
  });

  it("buying charges the database price once, writes the ledger and equips the first of a kind", async () => {
    const p = await player(500);
    const glow = await bySlug("name-glow");
    const r = await buyItem(t.prisma, { userId: p.userId, itemId: glow.id });
    expect(r).toMatchObject({ replayed: false, balance: 500 - glow.price });
    expect(await getBalance(t.prisma, p.acctId)).toBe(500 - glow.price);
    const tx = await t.prisma.tokenTransaction.findMany({ where: { mcAccountId: p.acctId, type: "PROFILE_SHOP" } });
    expect(tx).toHaveLength(1);
    expect(tx[0]!.amount).toBe(-glow.price);
    expect((await lookOf(t.prisma, p.userId)).name).toBe("glow");
    // buying it again charges nothing
    expect(await buyItem(t.prisma, { userId: p.userId, itemId: glow.id })).toMatchObject({ replayed: true });
    expect(await getBalance(t.prisma, p.acctId)).toBe(500 - glow.price);
  });

  it("refuses when there are not enough tokens, nothing is taken and nothing is owned", async () => {
    const p = await player(10);
    const crown = await bySlug("badge-crown");
    await expect(buyItem(t.prisma, { userId: p.userId, itemId: crown.id })).rejects.toMatchObject({ code: "INSUFFICIENT_FUNDS" });
    expect(await getBalance(t.prisma, p.acctId)).toBe(10);
    expect(await t.prisma.userProfileItem.count({ where: { userId: p.userId } })).toBe(0);
  });

  it("an item that is switched off can not be bought, a missing one is a 404", async () => {
    const p = await player(1000);
    const star = await bySlug("badge-star");
    await t.prisma.profileItem.update({ where: { id: star.id }, data: { enabled: false } });
    await expect(buyItem(t.prisma, { userId: p.userId, itemId: star.id })).rejects.toMatchObject({ code: "INVALID_STATE" });
    expect((await listShop(t.prisma, p.userId)).some((i) => i.slug === "badge-star")).toBe(false);
    await t.prisma.profileItem.update({ where: { id: star.id }, data: { enabled: true } });
    await expect(buyItem(t.prisma, { userId: p.userId, itemId: "00000000-0000-4000-8000-000000000000" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("one name effect at a time; badges up to the limit", async () => {
    const p = await player(100000);
    for (const s of ["name-glow", "name-neon"]) await buyItem(t.prisma, { userId: p.userId, itemId: (await bySlug(s)).id });
    expect((await lookOf(t.prisma, p.userId)).name).toBe("glow");      // the first one was put on
    await setEquipped(t.prisma, { userId: p.userId, itemId: (await bySlug("name-neon")).id, on: true });
    expect((await lookOf(t.prisma, p.userId)).name).toBe("neon");      // switching takes the other off
    expect(await t.prisma.userProfileItem.count({ where: { userId: p.userId, equipped: true, item: { kind: "NAME" } } })).toBe(1);
    await setEquipped(t.prisma, { userId: p.userId, itemId: (await bySlug("name-neon")).id, on: false });
    expect((await lookOf(t.prisma, p.userId)).name).toBeNull();

    const badges = await t.prisma.profileItem.findMany({ where: { kind: "BADGE" }, orderBy: { sortOrder: "asc" } });
    for (const b of badges) await buyItem(t.prisma, { userId: p.userId, itemId: b.id });
    expect((await lookOf(t.prisma, p.userId)).badges).toHaveLength(MAX_SHOWN_BADGES);
    const unshown = await t.prisma.userProfileItem.findFirstOrThrow({ where: { userId: p.userId, equipped: false, item: { kind: "BADGE" } } });
    await expect(setEquipped(t.prisma, { userId: p.userId, itemId: unshown.itemId, on: true })).rejects.toMatchObject({ code: "INVALID_STATE" });
    const shown = await t.prisma.userProfileItem.findFirstOrThrow({ where: { userId: p.userId, equipped: true, item: { kind: "BADGE" } } });
    await setEquipped(t.prisma, { userId: p.userId, itemId: shown.itemId, on: false });
    await setEquipped(t.prisma, { userId: p.userId, itemId: unshown.itemId, on: true });
    const m = await looksFor(t.prisma, [p.userId]);
    expect(m.get(p.userId)!.badges).toHaveLength(MAX_SHOWN_BADGES);
  });

  it("you can not put on something you do not own, or somebody else's", async () => {
    const a = await player(1000), b = await player(0);
    const glow = await bySlug("name-glow");
    await buyItem(t.prisma, { userId: a.userId, itemId: glow.id });
    await expect(setEquipped(t.prisma, { userId: b.userId, itemId: glow.id, on: true })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("admin: add, change price, validate, and delete only when nobody owns it", async () => {
    await expect(saveItem(t.prisma, { slug: "x", kind: "NAME", name: "X", description: "", icon: "", color: "", style: "does-not-exist", price: 5, enabled: true, sortOrder: 0 }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveItem(t.prisma, { slug: "x", kind: "BADGE", name: "X", description: "", icon: "", color: "", style: "", price: 5, enabled: true, sortOrder: 0 }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveItem(t.prisma, { slug: "x", kind: "BADGE", name: "X", description: "", icon: "🌙", color: "red", style: "", price: 5, enabled: true, sortOrder: 0 }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveItem(t.prisma, { slug: "x", kind: "BADGE", name: "X", description: "", icon: "🌙", color: "#112233", style: "", price: -1, enabled: true, sortOrder: 0 }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    const made = await saveItem(t.prisma, { slug: "Badge-Moon", kind: "BADGE", name: "Moon", description: "Night owl", icon: "🌙", color: "#6366f1", style: "", price: 33, enabled: true, sortOrder: 5 }, actor);
    expect(made).toMatchObject({ slug: "badge-moon", price: 33, kind: "BADGE" });
    await saveItem(t.prisma, { slug: "badge-moon", kind: "BADGE", name: "Moon", description: "Night owl", icon: "🌙", color: "#6366f1", style: "", price: 44, enabled: true, sortOrder: 5 }, actor);
    expect((await bySlug("badge-moon")).price).toBe(44);
    await expect(saveItem(t.prisma, { slug: "badge-moon", kind: "NAME", name: "Moon", description: "", icon: "", color: "", style: "glow", price: 1, enabled: true, sortOrder: 0 }, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });
    const p = await player(100);
    await buyItem(t.prisma, { userId: p.userId, itemId: made.id });
    expect(await getBalance(t.prisma, p.acctId)).toBe(56);   // charged the new price
    await expect(deleteItem(t.prisma, "badge-moon", actor)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await saveItem(t.prisma, { slug: "badge-fresh", kind: "BADGE", name: "Fresh", description: "", icon: "🍃", color: "#22c55e", style: "", price: 1, enabled: true, sortOrder: 0 }, actor);
    await deleteItem(t.prisma, "badge-fresh", actor);
    await expect(deleteItem(t.prisma, "badge-fresh", actor)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("earned badges (achievements)", () => {
  const base = { playtimeSeconds: 0, votes: 0, purchases: 0, websiteDays: 0, premium: false, shopItems: 0, webRankCount: 0 };
  it("start with nothing for a brand-new player", () => {
    expect(achievementsFor(base).filter((a) => a.earned)).toHaveLength(0);
    expect(achievementsFor(base)).toHaveLength(ACHIEVEMENTS.length);
  });
  it("switch on exactly at their goal, with progress capped", () => {
    const a = (o: Partial<typeof base>) => Object.fromEntries(achievementsFor({ ...base, ...o }).map((x) => [x.id, x]));
    expect(a({ playtimeSeconds: 3599 })["hour-1"]!.earned).toBe(false);
    expect(a({ playtimeSeconds: 3600 })["hour-1"]!.earned).toBe(true);
    expect(a({ playtimeSeconds: 100 * 3600 })["hour-100"]!.earned).toBe(true);
    expect(a({ playtimeSeconds: 100 * 3600 })["hour-500"]).toMatchObject({ earned: false, progress: 100, goal: 500 });
    expect(a({ playtimeSeconds: 900 * 3600 })["hour-500"]).toMatchObject({ earned: true, progress: 500 });
    expect(a({ votes: 25 })["vote-25"]!.earned).toBe(true);
    expect(a({ premium: true }).premium!.earned).toBe(true);
    expect(a({ shopItems: 5 }).collector!.earned).toBe(true);
    expect(a({ webRankCount: 1 }).team!.earned).toBe(true);
    expect(new Set(ACHIEVEMENTS.map((x) => x.id)).size).toBe(ACHIEVEMENTS.length);
  });
});
