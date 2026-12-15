import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, key, type TestDb } from "./helpers/db.ts";
import { makeLinkedUser } from "./helpers/users.ts";
import { recordPlaytime } from "../src/services/playtime.ts";
import { getBalance } from "../src/services/tokens.ts";
import { activeBoost, claimDaily, EXTRAS_DEFAULTS, feeFor, getExtras, payPlayer, saveExtras } from "../src/services/extras.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };
const D = new Date("2026-12-10T10:00:00Z");
const acc = async () => { const u = await makeLinkedUser(t.prisma); return (await t.prisma.minecraftAccount.findUniqueOrThrow({ where: { mcUuid: u.mcUuid } })); };
const give = (id: string, n: number) => t.prisma.tokenBalance.upsert({ where: { mcAccountId: id }, create: { mcAccountId: id, balance: n }, update: { balance: n } });

describe("daily reward", () => {
  it("pays base, grows with the streak, resets after a missed day, once per day", async () => {
    await saveExtras(t.prisma, { ...EXTRAS_DEFAULTS, dailyBase: 2, dailyBonus: 3, dailyMaxStreak: 3 }, actor);
    const a = await acc();
    const day = (n: number) => new Date(D.getTime() + n * 86_400_000);
    expect(await claimDaily(t.prisma, { mcAccountId: a.id, now: D })).toMatchObject({ claimed: true, reward: 2, streak: 1, balance: 2 });
    expect(await claimDaily(t.prisma, { mcAccountId: a.id, now: new Date(D.getTime() + 3600_000) })).toMatchObject({ claimed: false, reward: 0, streak: 1 });
    expect(await claimDaily(t.prisma, { mcAccountId: a.id, now: day(1) })).toMatchObject({ reward: 5, streak: 2 });
    expect(await claimDaily(t.prisma, { mcAccountId: a.id, now: day(2) })).toMatchObject({ reward: 8, streak: 3 });
    expect(await claimDaily(t.prisma, { mcAccountId: a.id, now: day(3) })).toMatchObject({ reward: 8, streak: 4 });   // capped
    expect(await claimDaily(t.prisma, { mcAccountId: a.id, now: day(5) })).toMatchObject({ reward: 2, streak: 1 });   // missed a day
    expect(await getBalance(t.prisma, a.id)).toBe(2 + 5 + 8 + 8 + 2);
  });
  it("is refused when switched off, and for players without a website account", async () => {
    const a = await acc();
    const plain = await t.prisma.minecraftAccount.create({ data: { mcUuid: crypto.randomUUID(), username: "Nolink" } });
    await expect(claimDaily(t.prisma, { mcAccountId: plain.id, now: D })).rejects.toMatchObject({ code: "INVALID_STATE" });
    await saveExtras(t.prisma, { ...EXTRAS_DEFAULTS, dailyOn: false }, actor);
    await expect(claimDaily(t.prisma, { mcAccountId: a.id, now: D })).rejects.toMatchObject({ code: "INVALID_STATE" });
    await saveExtras(t.prisma, { ...EXTRAS_DEFAULTS }, actor);
  });
  it("two claims at the same moment pay once", async () => {
    const a = await acc();
    const r = await Promise.all([claimDaily(t.prisma, { mcAccountId: a.id, now: D }), claimDaily(t.prisma, { mcAccountId: a.id, now: D })]);
    expect(r.filter((x) => x.claimed)).toHaveLength(1);
    expect(await getBalance(t.prisma, a.id)).toBe(1);
  });
});

describe("paying players", () => {
  const on = (o = {}) => saveExtras(t.prisma, { ...EXTRAS_DEFAULTS, payOn: true, payMin: 2, payDailyCap: 10, payFeePercent: 10, ...o }, actor);
  it("is off by default", async () => {
    const [a, b] = [await acc(), await acc()]; await give(a.id, 50);
    await saveExtras(t.prisma, { ...EXTRAS_DEFAULTS }, actor);
    await expect(payPlayer(t.prisma, { fromId: a.id, toId: b.id, amount: 5, key: key("p"), now: D })).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
  it("moves tokens with a rounded-down fee, replays safely, and enforces limits", async () => {
    await on();
    const [a, b] = [await acc(), await acc()]; await give(a.id, 50);
    const k = key("pay");
    expect(await payPlayer(t.prisma, { fromId: a.id, toId: b.id, amount: 5, key: k, now: D })).toMatchObject({ sent: 5, received: 5, fee: 0, balance: 45 });
    expect(await payPlayer(t.prisma, { fromId: a.id, toId: b.id, amount: 5, key: k, now: D })).toMatchObject({ sent: 5, balance: 45 });   // replay
    expect(await getBalance(t.prisma, b.id)).toBe(5);
    expect(await payPlayer(t.prisma, { fromId: a.id, toId: b.id, amount: 5, key: key("pay"), now: D })).toMatchObject({ received: 5 });   // 10% of 5 rounds down to 0
    await expect(payPlayer(t.prisma, { fromId: a.id, toId: b.id, amount: 1, key: key("pay"), now: D })).rejects.toMatchObject({ code: "VALIDATION" });     // below minimum
    await expect(payPlayer(t.prisma, { fromId: a.id, toId: b.id, amount: 2, key: key("pay"), now: D })).rejects.toMatchObject({ code: "INVALID_STATE" });   // daily cap 10 used
    await expect(payPlayer(t.prisma, { fromId: a.id, toId: a.id, amount: 2, key: key("pay"), now: D })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(feeFor(50, 10)).toBe(5);
  });
  it("cannot overspend, pay unlinked players, or send negative amounts", async () => {
    await on({ payDailyCap: 1000 });
    const [a, b] = [await acc(), await acc()]; await give(a.id, 3);
    await expect(payPlayer(t.prisma, { fromId: a.id, toId: b.id, amount: 4, key: key("pay"), now: D })).rejects.toMatchObject({ code: "INSUFFICIENT_FUNDS" });
    await expect(payPlayer(t.prisma, { fromId: a.id, toId: b.id, amount: -3, key: key("pay"), now: D })).rejects.toMatchObject({ code: "VALIDATION" });
    const plain = await t.prisma.minecraftAccount.create({ data: { mcUuid: crypto.randomUUID(), username: "Nolink2" } });
    await expect(payPlayer(t.prisma, { fromId: a.id, toId: plain.id, amount: 2, key: key("pay"), now: D })).rejects.toMatchObject({ code: "INVALID_STATE" });
    expect(await getBalance(t.prisma, a.id)).toBe(3);
  });
  it("two players paying each other at once do not deadlock and conserve tokens", async () => {
    await on({ payDailyCap: 1000, payFeePercent: 0 });
    const [a, b] = [await acc(), await acc()]; await give(a.id, 20); await give(b.id, 20);
    await Promise.all(Array.from({ length: 6 }, (_, i) => payPlayer(t.prisma, i % 2 ? { fromId: a.id, toId: b.id, amount: 3, key: key("x"), now: D } : { fromId: b.id, toId: a.id, amount: 2, key: key("y"), now: D })));
    expect((await getBalance(t.prisma, a.id)) + (await getBalance(t.prisma, b.id))).toBe(40);
  });
});

describe("boost windows", () => {
  it("only applies inside the window, and doubles whole earned time", async () => {
    const c = { ...EXTRAS_DEFAULTS, boostMultiplier: 2, boostStart: new Date("2026-12-12T00:00:00Z"), boostEnd: new Date("2026-12-14T00:00:00Z") };
    expect(activeBoost(c, new Date("2026-12-11T23:59:59Z"))).toBeNull();
    expect(activeBoost(c, new Date("2026-12-12T00:00:00Z"))?.multiplier).toBe(2);
    expect(activeBoost(c, new Date("2026-12-14T00:00:00Z"))).toBeNull();
    expect(activeBoost({ ...c, boostMultiplier: 1 }, new Date("2026-12-13T00:00:00Z"))).toBeNull();
    const a = await acc();
    const end = new Date("2026-12-13T12:00:00Z");
    const r = await recordPlaytime(t.prisma, { mcAccountId: a.id, idempotencyKey: key("b"), eligibleSeconds: 3600, periodStart: new Date(end.getTime() - 3600_000), periodEnd: end, secondsPerToken: 3600, multiplier: 2, now: end });
    expect(r.tokensAwarded).toBe(2);
    expect(r.totalSeconds).toBe(3600);   // real playtime is not inflated
  });
  it("cannot be used to bypass the period checks", async () => {
    const a = await acc();
    const end = new Date("2026-12-13T12:00:00Z");
    await expect(recordPlaytime(t.prisma, { mcAccountId: a.id, idempotencyKey: key("b"), eligibleSeconds: 3600, periodStart: new Date(end.getTime() - 600_000), periodEnd: end, secondsPerToken: 3600, multiplier: 10, now: end })).rejects.toMatchObject({ code: "VALIDATION" });
  });
  it("validates what the admin saves", async () => {
    const bad = (o: object) => saveExtras(t.prisma, { ...EXTRAS_DEFAULTS, ...o }, actor);
    await expect(bad({ boostMultiplier: 50 })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(bad({ boostStart: new Date("2026-12-12") })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(bad({ boostStart: new Date("2026-12-12"), boostEnd: new Date("2026-12-11") })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(bad({ payFeePercent: 90 })).rejects.toMatchObject({ code: "VALIDATION" });
    await bad({});
    expect((await getExtras(t.prisma)).payOn).toBe(false);
  });
});

describe("plugin API routes for the extras", () => {
  it("daily and pay work through the signed API, and playtime reports the boost", async () => {
    const { randomBytes } = await import("node:crypto");
    const { handleServerApi } = await import("../src/api/server-api.ts");
    const { sign } = await import("../src/lib/server-auth.ts");
    const SECRET = randomBytes(32).toString("hex");
    const call = async (path: string, body: unknown, now: Date) => {
      const raw = JSON.stringify(body), nonce = randomBytes(16).toString("hex"), full = `/api/server/${path}`;
      const signature = sign({ secret: SECRET, serverName: "main", method: "POST", path: full, timestamp: now.getTime(), nonce, body: raw });
      const res = await handleServerApi(t.prisma, new Request("https://s.example.com" + full, { method: "POST", body: raw, headers: { "content-type": "application/json", "x-ts-server": "main", "x-ts-timestamp": String(now.getTime()), "x-ts-nonce": nonce, "x-ts-signature": signature } }), { secret: SECRET, now: () => now });
      return { status: res.status, ...(await res.json()) };
    };
    await saveExtras(t.prisma, { ...EXTRAS_DEFAULTS, payOn: true, payMin: 1, payDailyCap: 100, boostMultiplier: 2, boostStart: new Date("2026-12-09T00:00:00Z"), boostEnd: new Date("2026-12-12T00:00:00Z") }, actor);
    const now = new Date("2026-12-10T10:00:00Z");
    const [a, b] = [await makeLinkedUser(t.prisma), await makeLinkedUser(t.prisma)];
    const d = await call("daily", { mcUuid: a.mcUuid }, now);
    expect(d).toMatchObject({ status: 200, ok: true, data: { claimed: true, reward: 1 } });
    expect((await call("daily", { mcUuid: a.mcUuid }, now)).data.claimed).toBe(false);
    const p = await call("pay", { fromUuid: a.mcUuid, toUsername: b.username, amount: 1, idempotencyKey: "pay-key-12345" }, now);
    expect(p).toMatchObject({ status: 200, data: { sent: 1, received: 1, balance: 0 } });
    expect((await call("pay", { fromUuid: a.mcUuid, toUsername: b.username, amount: 5, idempotencyKey: "pay-key-67890" }, now)).error.code).toBe("INSUFFICIENT_FUNDS");
    const pt = await call("playtime", { mcUuid: b.mcUuid, username: b.username, onlineMode: false, idempotencyKey: "playtime-key-1", eligibleSeconds: 3600, afkSeconds: 0, periodStart: new Date(now.getTime() - 3600_000).toISOString(), periodEnd: now.toISOString(), secondsPerToken: 3600 }, now);
    expect(pt).toMatchObject({ ok: true, data: { tokensAwarded: 2, boost: 2 } });
    expect((await call("extras", {}, now)).data.boost.multiplier).toBe(2);
    await saveExtras(t.prisma, { ...EXTRAS_DEFAULTS }, actor);
  });
});
