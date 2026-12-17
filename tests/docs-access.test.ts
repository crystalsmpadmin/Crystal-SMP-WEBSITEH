import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { DEV_DOCS, getPublicDocs, setPublicDocs } from "../src/services/devdocs.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });

describe("which docs are public", () => {
  it("only Credits is public until an admin chooses", async () => {
    expect(await getPublicDocs(t.prisma)).toEqual(["credits"]);
  });
  it("saves only known pages, in menu order, and writes an audit row", async () => {
    const saved = await setPublicDocs(t.prisma, ["plugin", "nope", "credits", "../etc/passwd"], { actorLabel: "test" });
    expect(saved).toEqual(["plugin", "credits"]);
    expect(await getPublicDocs(t.prisma)).toEqual(["plugin", "credits"]);
    expect(await t.prisma.adminAuditLog.count({ where: { action: "docs.public" } })).toBe(1);
  });
  it("an empty choice means nothing is public (admins still see everything)", async () => {
    expect(await setPublicDocs(t.prisma, [], { actorLabel: "test" })).toEqual([]);
    expect(await getPublicDocs(t.prisma)).toEqual([]);
    expect(DEV_DOCS.length).toBeGreaterThan(5);
  });
  it("a broken stored value falls back to the default", async () => {
    await t.prisma.setting.upsert({ where: { key: "docs.public" }, create: { key: "docs.public", value: "{oops" }, update: { value: "{oops" } });
    expect(await getPublicDocs(t.prisma)).toEqual(["credits"]);
  });
});
