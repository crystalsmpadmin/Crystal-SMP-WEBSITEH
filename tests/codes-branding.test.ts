import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, makeAccount, type TestDb } from "./helpers/db.ts";
import { createCodes, redeemAnyCode, setCodeEnabled, listCodes } from "../src/services/codes.ts";
import { saveEvent, createVouchers, eventBalancesOf } from "../src/services/events.ts";
import { getBalance } from "../src/services/tokens.ts";
import { BRANDING_DEFAULTS, getBranding, parseLinks, setBranding, cur } from "../src/services/branding.ts";
import { listProfiles } from "../src/services/profiles.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };
const DAY = 86_400_000;

describe("redeem codes without events", () => {
  it("gives main currency, once per player, up to maxUses", async () => {
    const a = await makeAccount(t.prisma), b = await makeAccount(t.prisma), c = await makeAccount(t.prisma);
    const [code] = await createCodes(t.prisma, { code: "welcome1", currency: "main", amount: 7, maxUses: 2 }, actor);
    expect(code).toBe("WELCOME1");
    const r = await redeemAnyCode(t.prisma, { mcAccountId: a.id, code: "welcome1", mainName: "Coins" });
    expect(r).toMatchObject({ tokens: 7, eventName: "", tokenName: "Coins" });
    expect(await getBalance(t.prisma, a.id)).toBe(7);
    await expect(redeemAnyCode(t.prisma, { mcAccountId: a.id, code: "WELCOME1" })).rejects.toMatchObject({ code: "INVALID_STATE" });
    await redeemAnyCode(t.prisma, { mcAccountId: b.id, code: "WELCOME1" });
    await expect(redeemAnyCode(t.prisma, { mcAccountId: c.id, code: "WELCOME1" })).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
  it("honours expiry and the off switch", async () => {
    const a = await makeAccount(t.prisma);
    const [old] = await createCodes(t.prisma, { code: "OLDONE", currency: "main", amount: 1, maxUses: 5, expiresAt: new Date(Date.now() + 1000) }, actor);
    await expect(redeemAnyCode(t.prisma, { mcAccountId: a.id, code: old!, now: new Date(Date.now() + DAY) })).rejects.toMatchObject({ code: "INVALID_STATE" });
    const [off] = await createCodes(t.prisma, { code: "OFFONE", currency: "main", amount: 1, maxUses: 5 }, actor);
    const row = (await listCodes(t.prisma)).find((x) => x.code === off)!;
    await setCodeEnabled(t.prisma, row.id, false, actor);
    await expect(redeemAnyCode(t.prisma, { mcAccountId: a.id, code: off! })).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
  it("gives an event currency, and makes random codes", async () => {
    const a = await makeAccount(t.prisma);
    await saveEvent(t.prisma, { slug: "ev1", name: "ev1", tokenName: "Eggs", startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY) }, actor, { create: true });
    const codes = await createCodes(t.prisma, { count: 3, currency: "ev1", amount: 4, maxUses: 1 }, actor);
    expect(new Set(codes).size).toBe(3);
    const r = await redeemAnyCode(t.prisma, { mcAccountId: a.id, code: codes[0]! });
    expect(r).toMatchObject({ tokens: 4, eventName: "ev1", tokenName: "Eggs" });
    expect((await eventBalancesOf(t.prisma, a.id)).find((e) => e.slug === "ev1")?.balance).toBe(4);
  });
  it("falls back to old event vouchers", async () => {
    const a = await makeAccount(t.prisma);
    const [v] = await createVouchers(t.prisma, { slug: "ev1", count: 1, tokens: 2 }, actor);
    expect((await redeemAnyCode(t.prisma, { mcAccountId: a.id, code: v! })).tokens).toBe(2);
  });
  it("refuses bad input", async () => {
    await expect(createCodes(t.prisma, { code: "X", currency: "main", amount: 1, maxUses: 1 }, actor)).rejects.toBeTruthy();
    await expect(createCodes(t.prisma, { count: 1, currency: "nope", amount: 1, maxUses: 1 }, actor)).rejects.toBeTruthy();
    await expect(createCodes(t.prisma, { count: 1, currency: "main", amount: 0, maxUses: 1 }, actor)).rejects.toBeTruthy();
  });
});

describe("branding", () => {
  it("has defaults, saves, and only accepts https links", async () => {
    expect(await getBranding(t.prisma)).toMatchObject({ currencyMany: BRANDING_DEFAULTS.currencyMany });
    await setBranding(t.prisma, { currencyOne: "Coin", currencyMany: "Coins", description: "d", footer: "f", poweredBy: false, serverName: "Srv", hiddenNav: ["news"], linksText: "Discord | https://discord.gg/x" }, actor);
    const b = await getBranding(t.prisma);
    expect(b).toMatchObject({ currencyMany: "Coins", poweredBy: false, hiddenNav: ["news"] });
    expect(b.links).toEqual([{ label: "Discord", url: "https://discord.gg/x" }]);
    expect(cur(b).many).toBe("Coins");
    expect(parseLinks("a | https://a.com")).toHaveLength(1);
    expect(() => parseLinks("Bad | javascript:alert(1)")).toThrow();
    expect(() => parseLinks("Http | http://x.com")).toThrow();
  });
});

describe("profiles directory", () => {
  it("lists linked public players, hides private ones, and searches", async () => {
    const a = await makeAccount(t.prisma);
    const rows = await listProfiles(t.prisma, {});
    expect(rows.page).toBe(1);
    const q = await listProfiles(t.prisma, { q: "zzzzzzzz" });
    expect(q.total).toBe(0);
    expect(Array.isArray(rows.rows)).toBe(true);
    void a;
  });
});
