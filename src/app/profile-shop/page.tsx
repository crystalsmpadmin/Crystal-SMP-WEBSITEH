import type { Metadata } from "next";
import Link from "next/link";
import { getPrisma } from "../../lib/db.ts";
import { csrfToken, currentAuth } from "../../web/session.ts";
import { getBalance } from "../../services/tokens.ts";
import { ITEM_KINDS, KIND_LABEL, MAX_SHOWN_BADGES, listShop, lookOf, type ItemKind, type ShopItem } from "../../services/profile-shop.ts";
import { buyProfileItemAction, equipProfileItemAction } from "../actions.ts";
import { Notice } from "../Notice.tsx";
import { CountUp } from "../shop/CountUp.tsx";
import { ProfileAvatar } from "../ProfileAvatar.tsx";
import { BannerFx, FrameWrap, FxName, ShopBadge } from "../ProfileFx.tsx";

export const metadata: Metadata = { title: "Profile shop" };
export const dynamic = "force-dynamic";

const BLURB: Record<ItemKind, string> = {
  BADGE: `Little symbols next to your name. Show up to ${MAX_SHOWN_BADGES} at once.`,
  NAME: "Make your display name stand out. One at a time.",
  BANNER: "Moving effects over your profile banner. One at a time.",
  FRAME: "A ring around your avatar. One at a time.",
};

function Preview({ item, name }: { item: ShopItem; name: string }) {
  if (item.kind === "BADGE") return <div className="pe-preview"><span className="scale-125"><ShopBadge item={item} /></span></div>;
  if (item.kind === "NAME") return <div className="pe-preview"><span className="text-2xl font-bold"><FxName text={name} effect={item.style} /></span></div>;
  if (item.kind === "BANNER") return <div className="pe-preview pe-preview-banner"><BannerFx effect={item.style} /><span className="relative text-sm font-semibold text-white/80">Your banner</span></div>;
  return <div className="pe-preview"><FrameWrap effect={item.style}><span className="inline-flex h-14 w-14 items-center justify-center rounded-xl bg-zinc-800 text-xl font-bold text-zinc-300">{name.slice(0, 1).toUpperCase()}</span></FrameWrap></div>;
}

export default async function ProfileShop({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { e, ok } = await searchParams;
  const db = getPrisma();
  const auth = await currentAuth();
  const user = auth?.user.status === "ACTIVE" ? auth.user : null;
  const acct = user ? await db.minecraftAccount.findUnique({ where: { userId: user.id } }) : null;
  const balance = acct ? await getBalance(db, acct.id) : null;
  const items = await listShop(db, user && acct ? user.id : null);
  const look = user && acct ? await lookOf(db, user.id) : null;
  const csrf = auth ? await csrfToken() : "";
  const name = acct?.username ?? "YourName";
  const mine = items.filter((i) => i.owned);
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const canBuy = balance !== null;

  return (
    <div className="space-y-6">
      <Notice error={e} ok={ok} />
      <section className="pe-hero space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight">Profile shop</h1>
            <p className="max-w-xl text-sm text-zinc-300">Spend your tokens on badges and effects for your profile. They are only for show, they never change anything in the game.</p>
          </div>
          {balance !== null && <p className="text-sm text-zinc-300">Your balance: <b className="text-xl text-amber-400"><CountUp value={balance} /></b></p>}
        </div>
        {acct && look && (
          <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/40">
            <div className="relative h-20" style={{ background: "linear-gradient(135deg, var(--a500), var(--z800, #222))" }}><BannerFx effect={look.banner} /></div>
            <div className="flex flex-wrap items-center gap-3 px-4 pb-3">
              <div className="-mt-7"><FrameWrap effect={look.frame}><ProfileAvatar userId={user!.id} hasAvatar={false} version={0} skin={null} name={name} size={64} /></FrameWrap></div>
              <div className="min-w-0 pt-2">
                <p className="truncate text-lg font-bold"><FxName text={name} effect={look.name} /></p>
                <p className="flex flex-wrap gap-1">{look.badges.length === 0 ? <span className="text-xs text-zinc-500">No badges on show yet</span> : look.badges.map((b) => <ShopBadge key={b.id} item={b} />)}</p>
              </div>
              <Link href={`/u/${encodeURIComponent(name)}`} className="btn-ghost ml-auto">See my profile</Link>
            </div>
          </div>)}
        {!auth && <p className="text-sm text-zinc-300"><Link href="/login" className="underline">Sign in</Link> or <Link href="/register" className="underline">register</Link> to buy. You can look around first.</p>}
        {auth && !acct && <p className="text-sm text-zinc-300">Link your Minecraft account first: <Link href="/link" className="underline">link now</Link>.</p>}
      </section>

      {mine.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Your collection <span className="text-sm font-normal text-zinc-500">({mine.length})</span></h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map((i) => (
              <div key={i.id} className="pe-card pe-owned">
                <Preview item={i} name={name} />
                <div className="flex items-center justify-between gap-2"><b>{i.name}</b><span className="text-xs text-zinc-500">{KIND_LABEL[i.kind]}</span></div>
                <form action={equipProfileItemAction} className="mt-auto">{hidden}<input type="hidden" name="itemId" value={i.id} /><input type="hidden" name="on" value={i.equipped ? "0" : "1"} />
                  <button className={i.equipped ? "btn-ghost w-full" : "btn w-full"}>{i.equipped ? "Take off" : "Put on"}</button></form>
              </div>))}
          </div>
        </section>)}

      {ITEM_KINDS.map((k) => {
        const list = items.filter((i) => i.kind === k);
        if (list.length === 0) return null;
        return (
          <section key={k} className="space-y-3">
            <div><h2 className="text-xl font-semibold">{KIND_LABEL[k]}</h2><p className="text-sm text-zinc-400">{BLURB[k]}</p></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((i) => (
                <div key={i.id} className={`pe-card${i.owned ? " pe-owned" : ""}`}>
                  <Preview item={i} name={name} />
                  <div className="flex items-center justify-between gap-2"><b>{i.name}</b><span className="pe-price" title="tokens">{i.price} tokens</span></div>
                  <p className="text-xs text-zinc-400">{i.description}</p>
                  <div className="mt-auto">
                    {i.owned ? <p className="text-center text-sm text-emerald-400">{i.equipped ? "On your profile" : "Owned"}</p>
                      : canBuy ? (
                        <form action={buyProfileItemAction}>{hidden}<input type="hidden" name="itemId" value={i.id} />
                          <button className="btn w-full" disabled={(balance ?? 0) < i.price}>{(balance ?? 0) < i.price ? `Need ${i.price - (balance ?? 0)} more` : "Buy"}</button></form>
                      ) : <p className="text-center text-xs text-zinc-500">Sign in and link to buy</p>}
                  </div>
                </div>))}
            </div>
          </section>);
      })}
      {items.length === 0 && <p className="text-zinc-400">The profile shop is empty right now.</p>}
    </div>
  );
}
