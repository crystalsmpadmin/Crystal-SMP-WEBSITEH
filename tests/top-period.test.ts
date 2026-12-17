import { describe, expect, it } from "vitest";
import { periodStart } from "../src/services/top-period.ts";

describe("periodStart", () => {
  const now = new Date(Date.UTC(2026, 11, 15, 14, 30)); // Tue 15 Dec 2026
  it("alltime has no start", () => expect(periodStart("alltime", now)).toBeNull());
  it("daily = today 00:00 UTC", () => expect(periodStart("daily", now)?.toISOString()).toBe("2026-12-15T00:00:00.000Z"));
  it("weekly = Monday", () => expect(periodStart("weekly", now)?.toISOString()).toBe("2026-12-14T00:00:00.000Z"));
  it("weekly on a Sunday goes back six days", () => expect(periodStart("weekly", new Date(Date.UTC(2026, 11, 20, 3)))?.toISOString()).toBe("2026-12-14T00:00:00.000Z"));
  it("weekly across a month start", () => expect(periodStart("weekly", new Date(Date.UTC(2026, 11, 2, 3)))?.toISOString()).toBe("2026-11-30T00:00:00.000Z"));
  it("minutely and hourly", () => {
    const now = new Date(Date.UTC(2026, 11, 16, 5, 42, 33));
    expect(periodStart("minutely", now)?.toISOString()).toBe("2026-12-16T05:42:00.000Z");
    expect(periodStart("hourly", now)?.toISOString()).toBe("2026-12-16T05:00:00.000Z");
  });

  it("monthly and yearly", () => {
    expect(periodStart("monthly", now)?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(periodStart("yearly", now)?.toISOString()).toBe("2027-01-01T00:00:00.000Z".replace("2027", "2026"));
  });
});

import { afterAll, beforeAll } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { topForPeriod } from "../src/services/top-period.ts";

describe("topForPeriod", () => {
  let t: TestDb;
  beforeAll(async () => { t = await createTestDb(); });
  afterAll(async () => { await t.close(); });
  const NOW = new Date(Date.UTC(2026, 11, 15, 12));
  async function player(name: string, balance: number, txs: { amount: number; at: Date }[]) {
    const a = await t.prisma.minecraftAccount.create({ data: { mcUuid: crypto.randomUUID(), username: name } });
    await t.prisma.tokenBalance.create({ data: { mcAccountId: a.id, balance } });
    let i = 0;
    for (const x of txs) await t.prisma.tokenTransaction.create({ data: { mcAccountId: a.id, amount: x.amount, balanceAfter: balance, type: "ADMIN_GIVE", idempotencyKey: `${name}-${i++}`, createdAt: x.at } });
    return a;
  }
  it("alltime = balance, weekly/daily = credits since the start, spending ignored, uuid included", async () => {
    const day = (d: number) => new Date(Date.UTC(2026, 11, d, 8));
    const a = await player("Alice", 500, [{ amount: 100, at: day(15) }, { amount: -50, at: day(15) }, { amount: 30, at: day(1) }]);
    await player("Bob", 900, [{ amount: 200, at: day(14) }]);
    const all = await topForPeriod(t.prisma, 5, "alltime", NOW);
    expect(all.map((r) => r.username)).toEqual(["Bob", "Alice"]);
    expect(all[1]!.uuid).toBe(a.mcUuid);
    expect((await topForPeriod(t.prisma, 5, "daily", NOW)).map((r) => [r.username, r.balance])).toEqual([["Alice", 100]]);
    expect((await topForPeriod(t.prisma, 5, "weekly", NOW)).map((r) => [r.username, r.balance])).toEqual([["Bob", 200], ["Alice", 100]]);
    expect((await topForPeriod(t.prisma, 5, "monthly", NOW)).map((r) => [r.username, r.balance])).toEqual([["Bob", 200], ["Alice", 130]]);
  });
});
