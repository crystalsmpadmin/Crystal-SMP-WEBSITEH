import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import Link from "next/link";
import { getPrisma } from "../../lib/db.ts";
import { csrfToken, currentAuth } from "../../web/session.ts";
import { catalog } from "../../services/queries.ts";
import { getBalance } from "../../services/tokens.ts";
import { eventBalancesOf } from "../../services/events.ts";
import { buyAction } from "../actions.ts";
import { getShopStatus } from "../../services/shop-status.ts";
import { Notice } from "../Notice.tsx";
import { getSiteTexts } from "../../services/site-config.ts";
import { Intro } from "../Intro.tsx";
import { ShopBrowser, type ShopCategory } from "./ShopBrowser.tsx";
import { CountUp } from "./CountUp.tsx";
import { Confetti } from "./Confetti.tsx";

export default async function Shop({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { e, ok } = await searchParams;
  const texts = await getSiteTexts(getPrisma());
  const db = getPrisma();
  const auth = await currentAuth();
  const categories = await catalog(db);
  const status = await getShopStatus(db);
  let balance: number | null = null;
  let eventBal = new Map<string, number>();
  if (auth?.user.status === "ACTIVE") {
    const acct = await db.minecraftAccount.findUnique({ where: { userId: auth.user.id } });
    if (acct) {
      balance = await getBalance(db, acct.id);
      eventBal = new Map((await eventBalancesOf(db, acct.id)).map((x) => [x.slug, x.balance]));
    }
  }
  const csrf = auth ? await csrfToken() : "";
  // Confetti only for a "Bought ..." message that this site signed itself (the same x-flash header the banner uses), never for a typed ?ok=.
  let bought = false;
  try { bought = /^ok:Bought(%20|\+| )/.test((await headers()).get("x-flash") ?? ""); } catch { bought = false; }
  const canBuy = balance !== null && !status.closed;
  const shop: ShopCategory[] = categories.map((c) => ({
    id: c.id, name: c.name,
    products: c.products.map((p) => ({
      id: p.id, name: p.name, description: p.description, lore: p.lore, price: p.price, currency: p.currency, imageUrl: p.imageUrl, rankName: p.rankName,
      eventName: p.event?.name ?? null, eventEnds: p.event ? p.event.endsAt.toISOString().slice(0, 16).replace("T", " ") : null,
      stockRemaining: p.stockRemaining, have: balance === null ? null : p.event ? (eventBal.get(p.event.slug) ?? 0) : balance, idem: randomUUID(),
    })),
  }));
  return (
    <div className="space-y-6">
      <Confetti fire={bought} />
      <div className="flex items-end justify-between"><h1 className="text-2xl font-bold">{texts.shopTitle}</h1>{balance !== null && <p className="text-sm text-zinc-400">Your balance: <b className="text-amber-400"><CountUp value={balance} /></b></p>}</div>
      <Intro text={texts.shopIntro} />
      <Notice error={e} ok={ok} />
      {status.closed && <div role="alert" className="rounded-lg border border-red-800 bg-red-950/60 px-4 py-3 text-sm text-red-200"><b>Shop closed.</b> {status.message}</div>}
      {!auth && <p className="text-sm text-zinc-400"><Link href="/login">Sign in</Link> or <Link href="/register">register</Link> to buy.</p>}
      {auth && balance === null && <p className="text-sm text-zinc-400">Link your Minecraft account first: <Link href="/link">link now</Link>.</p>}
      {categories.length === 0 ? <p className="text-zinc-400">The shop is empty right now.</p> : <ShopBrowser categories={shop} canBuy={canBuy} csrf={csrf} buy={buyAction} />}
    </div>
  );
}
