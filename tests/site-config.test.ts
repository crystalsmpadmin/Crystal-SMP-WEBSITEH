import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { registerUser } from "../src/services/auth.ts";
import {
  MENU_KEYS, TEXT_FIELDS, buildMenu, deleteSitePage, getPublishedPage, getSiteConfig, listSitePages, menuPages, readGeneral, readHome, readMenu, readTexts,
  saveGeneral, saveHome, saveMenu, saveSitePage, saveTexts,
} from "../src/services/site-config.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "test" };
let n = 0;
const reg = (name: string) => registerUser(t.prisma, { displayName: name, minecraftUsername: name, accountType: "OFFLINE", password: "a-long-test-password-1", confirmPassword: "a-long-test-password-1" }, { ip: `10.1.0.${++n}` });

describe("site config: defaults and bad stored data", () => {
  it("a fresh site has everything on and nothing overridden", async () => {
    const c = await getSiteConfig(t.prisma);
    expect(c.general).toEqual({ maintenance: false, maintenanceMessage: "", registrationOpen: true, registrationClosedMessage: "" });
    expect(c.home.showTopHolders && c.home.showServerStatus && c.home.showHowItWorks && c.home.showEventBanner).toBe(true);
    expect(c.home.title).toBe(""); expect(c.home.topCount).toBe(10);
    expect(c.menu.order).toEqual([...MENU_KEYS]); expect(c.menu.labels).toEqual({});
    expect(c.texts.shopTitle).toBe("Shop"); expect(c.texts.shopIntro).toBe("");
    expect(c.hiddenNav).toEqual([]);
  });
  it("broken or hostile stored values fall back to defaults, never throw", () => {
    for (const bad of [null, "", "not json", "[]", "5", '{"maintenance":"yes","topCount":"x","labels":5,"order":"shop"}']) {
      expect(readGeneral(bad).maintenance).toBe(false);
      expect(readGeneral(bad).registrationOpen).toBe(true);
      expect(readHome(bad).topCount).toBe(10);
      expect(readMenu(bad).order).toEqual([...MENU_KEYS]);
      expect(readTexts(bad).shopTitle).toBe("Shop");
    }
    expect(readHome('{"topCount":999}').topCount).toBe(25);
    expect(readHome('{"topCount":1}').topCount).toBe(3);
    expect(readMenu('{"order":["news","bogus","news","shop"]}').order).toEqual(["news", "shop", "vote", "events", "profiles", "profile-shop"]);
  });
});

describe("saving each settings page", () => {
  it("general: maintenance and registration are stored and audited", async () => {
    await saveGeneral(t.prisma, { maintenance: true, maintenanceMessage: "Back at 18:00", registrationOpen: false, registrationClosedMessage: "Invite only" }, actor);
    const c = await getSiteConfig(t.prisma);
    expect(c.general).toMatchObject({ maintenance: true, maintenanceMessage: "Back at 18:00", registrationOpen: false, registrationClosedMessage: "Invite only" });
    expect(await t.prisma.adminAuditLog.count({ where: { action: "site.general.save" } })).toBeGreaterThan(0);
    await expect(saveGeneral(t.prisma, { maintenance: false, maintenanceMessage: "x".repeat(301), registrationOpen: true, registrationClosedMessage: "" }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await saveGeneral(t.prisma, { maintenance: false, maintenanceMessage: "", registrationOpen: true, registrationClosedMessage: "" }, actor);
  });

  it("closed registration refuses new accounts on the server side, and opens again", async () => {
    await saveGeneral(t.prisma, { maintenance: false, maintenanceMessage: "", registrationOpen: false, registrationClosedMessage: "Invite only" }, actor);
    const e = await reg("ClosedOne").catch((x) => x);
    expect(e).toMatchObject({ code: "FORBIDDEN", message: "Invite only" });
    expect(await t.prisma.user.count({ where: { minecraftUsername: "ClosedOne" } })).toBe(0);
    await saveGeneral(t.prisma, { maintenance: false, maintenanceMessage: "", registrationOpen: false, registrationClosedMessage: "" }, actor);
    expect(await reg("ClosedTwo").catch((x) => x)).toMatchObject({ code: "FORBIDDEN" });   // default wording
    await saveGeneral(t.prisma, { maintenance: false, maintenanceMessage: "", registrationOpen: true, registrationClosedMessage: "" }, actor);
    expect((await reg("OpenAgain")).linkCode).toBeTruthy();
  });

  it("home: validates, stores, and the top list size is bounded", async () => {
    const base = { eyebrow: "", title: "", tagline: "", primaryLabel: "", secondaryLabel: "", welcome: "", howTitle: "", showEventBanner: true, showServerStatus: true, showHowItWorks: true, showTopHolders: true, topCount: 10 };
    await expect(saveHome(t.prisma, { ...base, title: "one two three four" }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveHome(t.prisma, { ...base, topCount: 2 }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveHome(t.prisma, { ...base, topCount: 26 }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveHome(t.prisma, { ...base, tagline: "x".repeat(301) }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await saveHome(t.prisma, { ...base, title: "Play Earn Win", tagline: "Hello {every}", welcome: "Line 1\nLine 2", showHowItWorks: false, topCount: 5 }, actor);
    const h = (await getSiteConfig(t.prisma)).home;
    expect(h).toMatchObject({ title: "Play Earn Win", tagline: "Hello {every}", welcome: "Line 1\nLine 2", showHowItWorks: false, topCount: 5, showTopHolders: true });
    await saveHome(t.prisma, base, actor);
  });

  it("menu: words, order and hidden entries (hidden is shared with Branding)", async () => {
    await expect(saveMenu(t.prisma, { labels: { shop: "x".repeat(25) }, position: {}, hidden: [] }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await saveMenu(t.prisma, { labels: { shop: "Store", vote: "Vote" /* same as default: not stored */ }, position: { news: 1, shop: 2 }, hidden: ["events", "bogus"] }, actor);
    const c = await getSiteConfig(t.prisma);
    expect(c.menu.labels).toEqual({ shop: "Store" });
    expect(c.menu.order.slice(0, 2)).toEqual(["news", "shop"]);
    expect(c.hiddenNav).toEqual(["events"]);
    expect(await t.prisma.setting.findUnique({ where: { key: "brand.hidden_nav" } })).toMatchObject({ value: "events" });
    await saveMenu(t.prisma, { labels: {}, position: {}, hidden: [] }, actor);
  });

  it("texts: only changed values are stored; clearing returns the default", async () => {
    const all = Object.fromEntries(TEXT_FIELDS.map((f) => [f.key, f.def]));
    await expect(saveTexts(t.prisma, { ...all, shopTitle: "x".repeat(61) }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveTexts(t.prisma, { ...all, voteIntro: "x".repeat(501) }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    const r = await saveTexts(t.prisma, { ...all, shopTitle: "Store", voteIntro: "Vote daily\nfor tokens" }, actor);
    expect(r.shopTitle).toBe("Store"); expect(r.voteIntro).toBe("Vote daily\nfor tokens"); expect(r.newsTitle).toBe("News and changes");
    expect(JSON.parse((await t.prisma.setting.findUnique({ where: { key: "site.texts" } }))!.value)).toEqual({ shopTitle: "Store", voteIntro: "Vote daily\nfor tokens" });
    expect((await saveTexts(t.prisma, all, actor)).shopTitle).toBe("Shop");
  });
});

describe("the menu the site draws", () => {
  const menu = readMenu('{"labels":{"shop":"Store"},"order":["news","shop"]}');
  it("uses the admin's words and order", () => {
    expect(buildMenu(menu, [], []).map((i) => i.label)).toEqual(["News", "Store", "Vote", "Events", "Profiles", "Profile shop"]);
    expect(buildMenu(menu, [], [])[1]).toMatchObject({ href: "/shop", external: false });
  });
  it("hides entries, and hiding Profiles hides the Profile shop too (as before)", () => {
    expect(buildMenu(menu, ["events"], []).map((i) => i.key)).not.toContain("events");
    const k = buildMenu(menu, ["profiles"], []).map((i) => i.key);
    expect(k).not.toContain("profiles"); expect(k).not.toContain("profile-shop");
    expect(buildMenu(menu, ["profile-shop"], []).map((i) => i.key)).toContain("profiles");
  });
  it("adds pages marked 'in menu' last, sorted, with long titles cut", () => {
    const m = buildMenu(menu, [], [{ slug: "b", title: "Bee", sortOrder: 2 }, { slug: "a", title: "A".repeat(40), sortOrder: 1 }]);
    expect(m.slice(-2).map((i) => i.href)).toEqual(["/p/a", "/p/b"]);
    expect(m[m.length - 2]!.label.length).toBe(24);
  });
});

describe("pages an admin writes", () => {
  it("create, validate, publish rules, menu list, edit, delete", async () => {
    const ok = { slug: "rules", title: "Rules", body: "# Rules\n- be nice", published: true, inMenu: true, sortOrder: 1 };
    for (const bad of [{ slug: "Bad Slug" }, { slug: "" }, { title: "" }, { title: "x".repeat(81) }, { body: "   " }, { body: "x".repeat(40_001) }]) await expect(saveSitePage(t.prisma, { ...ok, ...bad }, actor)).rejects.toMatchObject({ code: "VALIDATION" });
    const a = await saveSitePage(t.prisma, ok, actor);
    expect(await getPublishedPage(t.prisma, "rules")).toMatchObject({ title: "Rules", id: a.id });
    await expect(saveSitePage(t.prisma, { ...ok, title: "Dup" }, actor)).rejects.toMatchObject({ code: "VALIDATION" });   // same address, new page
    const draft = await saveSitePage(t.prisma, { ...ok, slug: "draft", title: "Draft", published: false }, actor);
    expect(await getPublishedPage(t.prisma, "draft")).toBeNull();
    expect((await menuPages(t.prisma)).map((p) => p.slug)).toEqual(["rules"]);   // drafts never reach the menu
    const edited = await saveSitePage(t.prisma, { ...ok, id: a.id, title: "House rules", inMenu: false }, actor);
    expect(edited.id).toBe(a.id);
    expect((await menuPages(t.prisma)).length).toBe(0);
    expect(await getPublishedPage(t.prisma, "../etc")).toBeNull();
    expect((await listSitePages(t.prisma)).length).toBe(2);
    await expect(saveSitePage(t.prisma, { ...ok, id: "00000000-0000-0000-0000-000000000000", slug: "zzz" }, actor)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await deleteSitePage(t.prisma, draft.id, actor);
    await expect(deleteSitePage(t.prisma, draft.id, actor)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteSitePage(t.prisma, "not-an-id", actor)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
