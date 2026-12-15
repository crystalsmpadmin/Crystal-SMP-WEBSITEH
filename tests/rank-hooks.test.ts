import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, makeAccount, type TestDb } from "./helpers/db.ts";
import { createRank, grantRank, listRanks, revokeRank, updateRank } from "../src/services/ranks.ts";
import { DEFAULT_HOOKS, getRankHooks, hookCommands, rankValues, setRankHooks } from "../src/services/rank-hooks.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "web:Boss" };
const vip = { name: "vip", displayName: "<gold>[VIP]</gold>", lpGroup: "vip_group", tabPrefix: null as string | null };

describe("rank automation", () => {
  it("with the default settings a rank gives exactly the old commands (own commands + the LuckPerms link)", () => {
    expect(hookCommands(DEFAULT_HOOKS, vip, "grant")).toEqual(["lp user {uuid} parent add vip_group"]);
    expect(hookCommands(DEFAULT_HOOKS, vip, "revoke")).toEqual(["lp user {uuid} parent remove vip_group"]);
    expect(hookCommands(DEFAULT_HOOKS, { ...vip, lpGroup: null }, "grant")).toEqual([]);   // no group, no LuckPerms line
  });

  it("fills the placeholders: derived prefix drops colour tags, an explicit prefix wins", () => {
    expect(rankValues(vip)).toMatchObject({ rank: "vip", display: "[VIP]", prefix: "[VIP] ", lpGroup: "vip_group" });
    expect(rankValues({ ...vip, tabPrefix: "&6[VIP]" }).prefix).toBe("&6[VIP]");
    const on = { ...DEFAULT_HOOKS, tab: { ...DEFAULT_HOOKS.tab, enabled: true } };
    expect(hookCommands(on, { ...vip, tabPrefix: "&6[VIP]" }, "grant")).toEqual(["lp user {uuid} parent add vip_group", "tab player {player} tabprefix &6[VIP]"]);
    expect(hookCommands(on, vip, "revoke")).toEqual(["lp user {uuid} parent remove vip_group", "tab player {player} tabprefix"]);
  });

  it("order is LuckPerms, TAB, PlaceholderAPI, NovaVault, and disabled plugins add nothing", () => {
    const h = {
      luckperms: DEFAULT_HOOKS.luckperms,
      tab: { enabled: true, grant: ["tab reload {rank}"], revoke: [] },
      papi: { enabled: true, grant: ["papi parse {player} %player_name%"], revoke: [] },
      ts: { enabled: false, grant: ["ts info"], revoke: [] },
    };
    expect(hookCommands(h, vip, "grant")).toEqual(["lp user {uuid} parent add vip_group", "tab reload vip", "papi parse {player} %player_name%"]);
  });

  it("a stray placeholder value cannot add extra lines or control characters", () => {
    const evil = { name: "x", displayName: "A\nop me", lpGroup: null, tabPrefix: null };
    const h = { ...DEFAULT_HOOKS, tab: { enabled: true, grant: ["tab player {player} tabprefix {prefix}"], revoke: [] } };
    for (const c of hookCommands(h, evil, "grant")) expect(c).not.toMatch(/[\n\r]/);
  });

  it("saves, validates (blocked/odd commands refused) and survives a broken setting", async () => {
    await setRankHooks(t.prisma, { tab: { enabled: true, grant: "tab player {player} tabprefix {prefix}\n\n", revoke: "tab player {player} tabprefix" }, papi: { enabled: true, grant: "papi parse {player} %vault_rank%" } }, actor);
    const h = await getRankHooks(t.prisma);
    expect(h.tab).toEqual({ enabled: true, grant: ["tab player {player} tabprefix {prefix}"], revoke: ["tab player {player} tabprefix"] });
    expect(h.papi.grant).toEqual(["papi parse {player} %vault_rank%"]);
    expect(h.luckperms.enabled).toBe(true);
    await expect(setRankHooks(t.prisma, { ts: { grant: Array.from({ length: 11 }, (_, i) => `ts info ${i}`).join("\n") } }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await t.prisma.setting.upsert({ where: { key: "ranks.hooks" }, update: { value: "{not json" }, create: { key: "ranks.hooks", value: "{not json" } });
    expect(await getRankHooks(t.prisma)).toEqual(DEFAULT_HOOKS);
  });

  it("giving and taking a rank returns the automated commands, including the TAB prefix of that rank", async () => {
    await setRankHooks(t.prisma, { luckperms: { enabled: true }, tab: { enabled: true, grant: "tab player {player} tabprefix {prefix}", revoke: "tab player {player} tabprefix" }, papi: { enabled: false } }, actor);
    await createRank(t.prisma, { name: "vip", displayName: "<gold>[VIP]", lpGroup: "vip_group", tabPrefix: "&6[VIP]" }, actor);
    const acct = await makeAccount(t.prisma);
    const g = await grantRank(t.prisma, { name: "vip", mcAccountId: acct.id }, actor);
    expect(g.commands).toEqual(["lp user {uuid} parent add vip_group", "tab player {player} tabprefix &6[VIP]"]);
    const again = await grantRank(t.prisma, { name: "vip", mcAccountId: acct.id }, actor);
    expect(again.commands).toEqual([]);
    const r = await revokeRank(t.prisma, { name: "vip", mcAccountId: acct.id }, actor);
    expect(r.commands).toEqual(["lp user {uuid} parent remove vip_group", "tab player {player} tabprefix"]);
    await updateRank(t.prisma, { name: "vip", tabPrefix: "" }, actor);
    expect((await listRanks(t.prisma))[0]!.tabPrefix).toBeNull();
  });
});
