import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/db.ts";
import { buildShopPack, importShopPack, parseShopPack, shopPackToText, SHOP_PACK_EXAMPLE } from "../src/services/shop-pack.ts";

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); await t.prisma.product.deleteMany({}); await t.prisma.category.deleteMany({}); });
afterAll(async () => { await t.close(); });
const actor = { actorLabel: "web:Boss" };

describe("shop packs", () => {
  it("rejects bad files with a plain message", () => {
    expect(() => parseShopPack("")).toThrow(/Paste/);
    expect(() => parseShopPack("{nope")).toThrow(/valid JSON/);
    expect(() => parseShopPack('{"format":"x"}')).toThrow(/not a NovaVault shop pack/);
    const p = JSON.parse(shopPackToText(SHOP_PACK_EXAMPLE));
    p.categories[0].items[0].price = -1;
    expect(() => parseShopPack(JSON.stringify(p))).toThrow(/Kits > Diamond kit price/);
    p.categories[0].items[0].price = 5; p.categories[0].items[0].commands = "give x";
    expect(() => parseShopPack(JSON.stringify(p))).toThrow(/commands must be a list/);
  });

  it("check only changes nothing; import adds, switches command items OFF, and is safe to repeat", async () => {
    const text = shopPackToText(SHOP_PACK_EXAMPLE);
    const dry = await importShopPack(t.prisma, text, actor, true);
    expect(dry).toMatchObject({ categoriesNew: 1, itemsNew: 1, dryRun: true });
    expect(await t.prisma.category.count()).toBe(0);

    const r = await importShopPack(t.prisma, text, actor);
    expect(r).toMatchObject({ categoriesNew: 1, itemsNew: 1 });
    expect(r.needReview).toEqual(["Kits > Diamond kit"]);
    const p = await t.prisma.product.findFirstOrThrow({ where: { name: "Diamond kit" } });
    expect(p).toMatchObject({ enabled: false, price: 20, perPlayerLimit: 3, commands: ["give {player} diamond 5"] });

    const again = await importShopPack(t.prisma, text, actor);
    expect(again).toMatchObject({ categoriesNew: 0, itemsNew: 0 });
    expect(again.itemsSkipped[0]).toContain("already there");
    expect(await t.prisma.product.count()).toBe(1);
  });

  it("export then import round-trips into a fresh shop", async () => {
    const out = await buildShopPack(t.prisma);
    expect(out.categories[0]!.items[0]).toMatchObject({ name: "Diamond kit", enabled: false });
    await t.prisma.product.deleteMany({}); await t.prisma.category.deleteMany({});
    const r = await importShopPack(t.prisma, shopPackToText(out), actor);
    expect(r.itemsNew).toBe(1);
  });

  it("reports an item that cannot be saved (unknown rank) and keeps going", async () => {
    const p = JSON.parse(shopPackToText(SHOP_PACK_EXAMPLE));
    p.categories[0].name = "Ranks";
    p.categories[0].items = [
      { name: "VIP", price: 5, type: "RANK", rankName: "doesnotexist", commands: [] },
      { name: "Cheap", price: 1, commands: [] , enabled: false },
    ];
    const r = await importShopPack(t.prisma, JSON.stringify(p), actor);
    expect(r.itemsNew).toBe(1);
    expect(r.itemsSkipped.join()).toContain("doesnotexist");
  });
});
