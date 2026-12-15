import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { applyTemplate, getTemplate, listCustomTemplates, deleteCustomTemplate, TEMPLATES } from "../src/services/templates.ts";
import { buildPack, installPack, packToText, parsePack, slugify } from "../src/services/template-pack.ts";
import { ALL_THEMES, ANIMATED_THEMES, STATIC_THEMES, THEME_COLORS, getAppearance } from "../src/services/appearance.ts";
import { contrast, listCustomThemes, mineCode, mineFromCode, saveCustomTheme } from "../src/services/themes.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "web:Boss" };

const good = () => ({
  format: "novavault-template", version: 1,
  template: { label: "Pixel Pals", about: "For friends", siteName: "Pixel Pals", eyebrow: "Pixel Pals", words: ["Play.", "Earn.", "Spend."], tagline: "Earn every {every}.", coin: "P", primary: "Join", secondary: "Shop", steps: [["Play", "Join in."], ["Earn", "Tokens come."], ["Spend", "Buy stuff."]] },
  theme: { name: "Pixel", colors: { bg: "#101820", card: "#1b2733", line: "#33475b", text: "#f2f7fb", muted: "#8fa3b5", accent: "#ffcc00" }, fx: "stars", fx1: "#ffcc00", fx2: "#ffffff" },
});

describe("more built-in themes", () => {
  it("the new still themes exist, have colours, and are readable", () => {
    for (const n of ["graphite", "mocha", "rose", "mint", "nord", "dracula", "paper", "lemonade", "neon-lights"]) {
      expect(STATIC_THEMES).toContain(n); expect(ALL_THEMES).toContain(n);
      const c = THEME_COLORS[n]!; expect(c, n).toBeTruthy();
      expect(contrast(c.text, c.bg), n).toBeGreaterThan(7);
    }
  });
  it("rainbow is animated (admins only) and neon-lights is a still theme visitors may pick", () => {
    expect(ANIMATED_THEMES).toContain("rainbow"); expect(STATIC_THEMES).not.toContain("rainbow");
    expect(STATIC_THEMES).toContain("neon-lights");
    expect(contrast(THEME_COLORS["rainbow"]!.text, THEME_COLORS["rainbow"]!.bg)).toBeGreaterThan(7);
  });
  it("every built-in theme has a CSS block in globals.css", async () => {
    const css = (await import("node:fs")).readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
    for (const id of ALL_THEMES) if (id !== "dark") expect(css, id).toContain(`[data-theme="${id}"]`);
  });
});

describe("template packs", () => {
  it("a built-in template exports and reads back the same", async () => {
    const pack = await buildPack(t.prisma, "sky-dash");
    expect(pack.format).toBe("novavault-template");
    expect(pack.theme?.colors).toEqual(THEME_COLORS.ocean);
    const again = parsePack(packToText(pack));
    expect(again.template.label).toBe("Sky Dash Gens");
    expect(again.theme?.fx).toBe("none");
  });
  it("installs a pack: template and theme appear, and it can be switched on with its theme", async () => {
    const r = await installPack(t.prisma, JSON.stringify(good()), actor);
    expect(r.template.id).toBe("t-pixel-pals"); expect(r.theme?.id).toBe("c-pixel-pals");
    expect((await listCustomTemplates(t.prisma)).map((x) => x.id)).toContain("t-pixel-pals");
    expect((await listCustomThemes(t.prisma)).find((x) => x.id === "c-pixel-pals")).toMatchObject({ fx: "stars" });
    await applyTemplate(t.prisma, "t-pixel-pals", true, actor);
    expect((await getTemplate(t.prisma)).label).toBe("Pixel Pals");
    expect(await getAppearance(t.prisma)).toMatchObject({ siteName: "Pixel Pals", defaultTheme: "c-pixel-pals" });
  });
  it("installing the same pack again updates it instead of piling up copies", async () => {
    await installPack(t.prisma, JSON.stringify(good()), actor);
    expect((await listCustomTemplates(t.prisma)).filter((x) => x.label === "Pixel Pals")).toHaveLength(1);
    expect((await listCustomThemes(t.prisma)).filter((x) => x.name === "Pixel")).toHaveLength(1);
  });
  it("never overwrites something different that already has the same id", async () => {
    const other = good(); other.template.tagline = "Different words."; other.theme.colors.accent = "#00ff99";
    const r = await installPack(t.prisma, JSON.stringify(other), actor);
    expect(r.template.id).toBe("t-pixel-pals-2"); expect(r.theme?.id).toBe("c-pixel-pals-2");
    expect((await listCustomTemplates(t.prisma)).find((x) => x.id === "t-pixel-pals")!.tagline).toBe("Earn every {every}.");
    expect((await listCustomThemes(t.prisma)).find((x) => x.id === "c-pixel-pals")!.colors.accent).toBe("#ffcc00");
  });
  it("a pack without a theme installs with the dark theme", async () => {
    const p = good() as Record<string, unknown>; delete p.theme; (p.template as Record<string, unknown>).label = "No Theme";
    const r = await installPack(t.prisma, JSON.stringify(p), actor);
    expect(r.theme).toBeNull(); expect(r.template.theme).toBe("dark");
  });
  it("round trip: an installed pack exports to a pack that installs the same", async () => {
    const out = packToText(await buildPack(t.prisma, "t-pixel-pals"));
    const r = await installPack(t.prisma, out, actor);
    expect(r.template.id).toBe("t-pixel-pals");
  });
  it("rejects anything that is not a good pack, with a plain message", () => {
    expect(() => parsePack("")).toThrow(/Paste a template pack/);
    expect(() => parsePack("not json")).toThrow(/not a template pack/);
    expect(() => parsePack("[]")).toThrow(/not a template pack/);
    expect(() => parsePack(JSON.stringify({ ...good(), format: "other" }))).toThrow(/not a NovaVault template pack/);
    expect(() => parsePack(JSON.stringify({ ...good(), version: 9 }))).toThrow(/version 9/);
    expect(() => parsePack("x".repeat(40_000))).toThrow(/too big/);
    const bad = good(); bad.template.words = ["a", "b"] as unknown as typeof bad.template.words;
    expect(() => parsePack(JSON.stringify(bad))).toThrow(/3 headline words/);
    const longTag = good(); longTag.template.tagline = "x".repeat(301);
    expect(() => parsePack(JSON.stringify(longTag))).toThrow(/Tagline/);
    const ctrl = good(); ctrl.template.label = "bad\u0000name";
    expect(() => parsePack(JSON.stringify(ctrl))).toThrow(/Template name/);
    const col = good(); col.theme.colors.bg = "red; background:url(x)";
    expect(() => parsePack(JSON.stringify(col))).toThrow(/colour "bg"/);
    const fx = good(); fx.theme.fx = "script";
    expect(() => parsePack(JSON.stringify(fx))).toThrow(/animation/);
  });
  it("a pack with unreadable theme text is refused at install and changes nothing", async () => {
    const before = (await listCustomTemplates(t.prisma)).length;
    const p = good(); p.template.label = "Unreadable"; p.theme.colors.text = "#101821";
    await expect(installPack(t.prisma, JSON.stringify(p), actor)).rejects.toMatchObject({ code: "VALIDATION" });
    expect((await listCustomTemplates(t.prisma)).length).toBe(before);
  });
  it("extra keys in a pack are ignored, never stored", async () => {
    const p = good() as Record<string, unknown>; (p.template as Record<string, unknown>).label = "Extra Keys"; (p.template as Record<string, unknown>).css = "body{display:none}"; p.script = "alert(1)";
    await installPack(t.prisma, JSON.stringify(p), actor);
    const stored = (await listCustomTemplates(t.prisma)).find((x) => x.label === "Extra Keys")!;
    expect(JSON.stringify(stored)).not.toContain("display:none");
  });
  it("deleting an installed template that is in use falls back to the default", async () => {
    await applyTemplate(t.prisma, "t-pixel-pals", false, actor);
    await deleteCustomTemplate(t.prisma, "t-pixel-pals", actor);
    expect((await getTemplate(t.prisma)).id).toBe("default");
    await expect(deleteCustomTemplate(t.prisma, "t-pixel-pals", actor)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("a template whose theme was deleted still switches on (dark theme)", async () => {
    await installPack(t.prisma, JSON.stringify({ ...good(), template: { ...good().template, label: "Orphan" } }), actor);
    const id = (await listCustomTemplates(t.prisma)).find((x) => x.label === "Orphan")!;
    const { deleteCustomTheme } = await import("../src/services/themes.ts");
    await deleteCustomTheme(t.prisma, id.theme, actor);
    await applyTemplate(t.prisma, id.id, true, actor);
    expect((await getAppearance(t.prisma)).defaultTheme).toBe("dark");
  });
  it("slugify is safe", () => {
    expect(slugify("Arrow Blitz × MC!!")).toBe("arrow-blitz-mc");
    expect(slugify("###")).toBe("pack");
    expect(TEMPLATES.length).toBeGreaterThan(3);
    void saveCustomTheme;
  });
});

describe("sharing a personal theme with a code", () => {
  const colors = { bg: "#0b1020", card: "#131a33", line: "#2c3a6b", text: "#eef1ff", muted: "#9aa5cc", accent: "#a78bfa" };
  it("a code round-trips and accepts messy input", () => {
    const code = mineCode(colors);
    expect(code).toBe("ts1-0b1020-131a33-2c3a6b-eef1ff-9aa5cc-a78bfa");
    expect(mineFromCode(code)).toBe("0b1020-131a33-2c3a6b-eef1ff-9aa5cc-a78bfa");
    expect(mineFromCode("  TS1-0B1020-131A33-2C3A6B-EEF1FF-9AA5CC-A78BFA \n")).toBe("0b1020-131a33-2c3a6b-eef1ff-9aa5cc-a78bfa");
    expect(mineFromCode("0b1020-131a33-2c3a6b-eef1ff-9aa5cc-a78bfa")).not.toBeNull();
  });
  it("rejects junk and fixes unreadable text", () => {
    expect(mineFromCode("hello")).toBeNull();
    expect(mineFromCode("ts1-0b1020-131a33-2c3a6b-eef1ff-9aa5cc")).toBeNull();
    expect(mineFromCode("ts1-0b1020-131a33-2c3a6b-eef1ff-9aa5cc-zzzzzz")).toBeNull();
    expect(mineFromCode("ts1-ffffff-ffffff-cccccc-fefefe-999999-ff0000")!.split("-")[3]).toBe("000000");
  });
});
