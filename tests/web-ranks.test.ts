import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { makeLinkedUser } from "./helpers/users.ts";
import { handleServerApi } from "../src/api/server-api.ts";
import { sign } from "../src/lib/server-auth.ts";
import { ADMIN_RANK, deleteWebRank, giveWebRank, listWebRanks, saveWebRank, webRanksOf } from "../src/services/web-ranks.ts";
import { isStaff, listProfiles, loadProfile, loadProfileExtras } from "../src/services/profiles.ts";
import { allDocs, deleteCustomDoc, listCustomDocs, saveCustomDoc } from "../src/services/devdocs.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };

describe("website ranks", () => {
  it("start with admin (the role) and the built-in staff badge", async () => {
    const l = await listWebRanks(t.prisma);
    expect(l.map((r) => r.name)).toEqual(["admin", "staff"]);
    expect(l[0]).toMatchObject({ name: "admin", builtin: true });
  });

  it("create, change, give, take and delete", async () => {
    await expect(saveWebRank(t.prisma, { name: "admin", display: "x", priority: 1, staff: false }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveWebRank(t.prisma, { name: "bad name", display: "x", priority: 1, staff: false }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveWebRank(t.prisma, { name: "ok", display: "", priority: 1, staff: false }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await saveWebRank(t.prisma, { name: "Helper", display: "<green>Helper", priority: 20, staff: false }, actor);
    await saveWebRank(t.prisma, { name: "helper", display: "<green>Helper!", priority: 21, staff: false }, actor);   // same id = changed
    expect((await listWebRanks(t.prisma)).find((r) => r.name === "helper")).toMatchObject({ display: "<green>Helper!", priority: 21 });

    const u = await makeLinkedUser(t.prisma);
    const acct = (await t.prisma.minecraftAccount.findUniqueOrThrow({ where: { userId: u.user.id } })).id;
    expect(await giveWebRank(t.prisma, { mcAccountId: acct, rank: "helper", give: true }, actor)).toMatchObject({ changed: true, rank: "helper" });
    expect(await giveWebRank(t.prisma, { mcAccountId: acct, rank: "helper", give: true }, actor)).toMatchObject({ changed: false });
    await expect(giveWebRank(t.prisma, { mcAccountId: acct, rank: "nonexistent", give: true }, actor)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const user = await t.prisma.user.findUniqueOrThrow({ where: { id: u.user.id } });
    expect((await webRanksOf(t.prisma, user)).map((r) => r.name)).toEqual(["helper"]);
    expect(await isStaff(t.prisma, user)).toBe(false);

    await saveWebRank(t.prisma, { name: "helper", display: "<green>Helper", priority: 21, staff: true }, actor);
    expect(await isStaff(t.prisma, user)).toBe(true);   // a rank marked "counts as staff"
    expect(await giveWebRank(t.prisma, { mcAccountId: acct, rank: "helper", give: false }, actor)).toMatchObject({ changed: true });
    expect(await giveWebRank(t.prisma, { mcAccountId: acct, rank: "helper", give: false }, actor)).toMatchObject({ changed: false });
    await deleteWebRank(t.prisma, "helper", actor);
    await expect(deleteWebRank(t.prisma, "staff", actor)).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("'admin' is the website admin role, with the admin badge", async () => {
    const boss = await makeLinkedUser(t.prisma); const other = await makeLinkedUser(t.prisma);
    const accOf = async (x: { user: { id: string } }) => (await t.prisma.minecraftAccount.findUniqueOrThrow({ where: { userId: x.user.id } })).id;
    expect(await giveWebRank(t.prisma, { mcAccountId: await accOf(boss), rank: "admin", give: true }, actor)).toMatchObject({ changed: true });
    const bu = await t.prisma.user.findUniqueOrThrow({ where: { id: boss.user.id } });
    expect(bu.role).toBe("ADMIN");
    expect((await webRanksOf(t.prisma, bu))[0]!.name).toBe(ADMIN_RANK.name);
    expect(await giveWebRank(t.prisma, { mcAccountId: await accOf(other), rank: "admin", give: true }, actor)).toMatchObject({ changed: true });
    expect(await giveWebRank(t.prisma, { mcAccountId: await accOf(boss), rank: "admin", give: false }, actor)).toMatchObject({ changed: true });
    await expect(giveWebRank(t.prisma, { mcAccountId: await accOf(other), rank: "admin", give: false }, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });   // the last admin stays
  });

  it("profile page numbers and the directory badges", async () => {
    const u = await makeLinkedUser(t.prisma);
    const acct = await t.prisma.minecraftAccount.findUniqueOrThrow({ where: { userId: u.user.id } });
    await saveWebRank(t.prisma, { name: "builder", display: "<aqua>Builder", priority: 5, staff: false }, actor);
    await giveWebRank(t.prisma, { mcAccountId: acct.id, rank: "builder", give: true }, actor);
    const p = (await loadProfile(t.prisma, acct.username))!;
    const x = await loadProfileExtras(t.prisma, p);
    expect(x).toMatchObject({ purchases: 0, votes: 0 });
    expect(x.players).toBeGreaterThan(0);
    expect(x.playtimePlace).toBeGreaterThan(0);
    const dir = await listProfiles(t.prisma, { q: acct.username.toLowerCase() });
    expect(dir.rows.find((r) => r.username === acct.username)?.badges.map((b) => b.name)).toEqual(["builder"]);
  });
});

describe("pages admins write", () => {
  it("create, change, list and delete; built-in addresses and bad addresses are refused", async () => {
    await expect(saveCustomDoc(t.prisma, { slug: "plugin", title: "x", body: "y", isPublic: true }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveCustomDoc(t.prisma, { slug: "../etc", title: "x", body: "y", isPublic: true }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveCustomDoc(t.prisma, { slug: "empty", title: "x", body: "  ", isPublic: true }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await saveCustomDoc(t.prisma, { slug: "Rules", title: "Server rules", body: "# Rules\n- be kind", isPublic: false }, actor);
    await saveCustomDoc(t.prisma, { slug: "rules", title: "Server rules", body: "# Rules\n- be kind\n- no cheats", isPublic: true }, actor);
    const l = await listCustomDocs(t.prisma);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ slug: "rules", isPublic: true });
    expect(l[0]!.body).toContain("no cheats");
    const all = await allDocs(t.prisma);
    expect(all.find((d) => d.slug === "rules")).toMatchObject({ custom: true, isPublic: true });
    expect(all.find((d) => d.slug === "credits")).toMatchObject({ custom: false, isPublic: true });
    await deleteCustomDoc(t.prisma, "rules", actor);
    expect(await listCustomDocs(t.prisma)).toHaveLength(0);
    await expect(deleteCustomDoc(t.prisma, "rules", actor)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("webrank plugin API", () => {
  const SECRET = randomBytes(32).toString("hex");
  async function call(route: string, body: unknown) {
    const raw = JSON.stringify(body), now = new Date(), nonce = randomBytes(12).toString("hex"), path = `/api/server/${route}`;
    const res = await handleServerApi(t.prisma, new Request("https://s.example" + path, {
      method: "POST", body: raw,
      headers: { "content-type": "application/json", "x-ts-server": "main", "x-ts-timestamp": String(now.getTime()), "x-ts-nonce": nonce,
        "x-ts-signature": sign({ secret: SECRET, serverName: "main", method: "POST", path, timestamp: now.getTime(), nonce, body: raw }) },
    }), { secret: SECRET, now: () => now });
    return { status: res.status, ...(await res.json()) };
  }
  it("list, give, give again, remove, unknown rank and unknown player", async () => {
    const u = await makeLinkedUser(t.prisma);
    const acct = await t.prisma.minecraftAccount.findUniqueOrThrow({ where: { userId: u.user.id } });
    const l = await call("webrank", { action: "list", actorName: "Boss" });
    expect(l.data.ranks.map((r: { name: string }) => r.name)).toContain("admin");
    expect((await call("webrank", { action: "give", username: acct.username, rank: "staff", actorName: "Boss" })).data).toMatchObject({ changed: true, rank: "staff" });
    expect((await call("webrank", { action: "give", username: acct.username, rank: "staff", actorName: "Boss" })).data).toMatchObject({ changed: false });
    expect((await call("webrank", { action: "remove", username: acct.username, rank: "staff", actorName: "Boss" })).data).toMatchObject({ changed: true });
    expect((await call("webrank", { action: "give", username: acct.username, rank: "nope", actorName: "Boss" })).status).toBe(404);
    expect((await call("webrank", { action: "give", username: "NoSuch_1", rank: "staff", actorName: "Boss" })).status).toBe(404);
    expect((await call("webrank", { action: "give", actorName: "Boss" })).status).toBe(400);
  });
});
