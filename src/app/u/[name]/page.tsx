import { cur, getBranding } from "../../../services/branding.ts";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { currentAuth } from "../../../web/session.ts";
import { loadProfile, loadProfileExtras } from "../../../services/profiles.ts";
import { ranksOf } from "../../../services/ranks.ts";
import { webRanksOf } from "../../../services/web-ranks.ts";
import { lookOf } from "../../../services/profile-shop.ts";
import { achievementsFor } from "../../../services/achievements.ts";
import { BadgePill, BannerFx, FrameWrap, FxName, ShopBadge } from "../../ProfileFx.tsx";
import { Rich } from "../../Rich.tsx";
import { ProfileAvatar } from "../../ProfileAvatar.tsx";

export const dynamic = "force-dynamic";
const day = (d: Date) => d.toISOString().slice(0, 10);

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  const { name } = await params;
  return { title: `${name.slice(0, 16)} - profile` };
}

export default async function Profile({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const db = getPrisma();
  const p = await loadProfile(db, name).catch(() => null);
  const me = await currentAuth().catch(() => null);
  if (!p) notFound();
  const mine = me?.user.id === p.userId;
  if (!p.isPublic && !mine) {
    return <div className="card space-y-2"><h1 className="text-xl font-bold">{p.username}</h1><p className="text-sm text-zinc-400">This profile is private.</p></div>;
  }
  const [ranks, skin, badges, x, look] = await Promise.all([
    ranksOf(db, p.accountId), db.skin.findUnique({ where: { mcAccountId: p.accountId }, select: { updatedAt: true } }),
    webRanksOf(db, { id: p.userId, role: p.role }), loadProfileExtras(db, p), lookOf(db, p.userId),
  ]);
  const owned = await db.userProfileItem.count({ where: { userId: p.userId } });
  const achievements = achievementsFor({ playtimeSeconds: p.playtimeSeconds, votes: x.votes, purchases: x.purchases, websiteDays: Math.floor((Date.now() - x.websiteSince.getTime()) / 86_400_000), premium: x.accountType === "PREMIUM", shopItems: owned, webRankCount: badges.length });
  const earned = achievements.filter((a) => a.earned), locked = achievements.filter((a) => !a.earned);
  const b = cur(await getBranding(db).catch(() => ({ currencyOne: "token", currencyMany: "tokens" })));
  const h = Math.floor(p.playtimeSeconds / 3600);
  return (
    <article className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-zinc-800">
        <div className="relative h-32 w-full sm:h-44" style={p.hasBanner ? undefined : { background: "linear-gradient(135deg, var(--a500), var(--z800, #222))" }}>
          {p.hasBanner && <img src={`/api/profile/${p.userId}/banner?v=${p.version}`} alt="" className="h-full w-full object-cover" />}
          <BannerFx effect={look.banner} />
        </div>
        <div className="flex flex-wrap items-end gap-4 bg-zinc-900/60 px-4 pb-4">
          <div className="-mt-12"><FrameWrap effect={look.frame}><ProfileAvatar userId={p.userId} hasAvatar={p.hasAvatar} version={p.version} skin={skin ? { id: p.accountId, v: skin.updatedAt.getTime() } : null} name={p.username} /></FrameWrap></div>
          <div className="min-w-0 grow pt-3">
            <h1 className="truncate text-2xl font-bold"><FxName text={p.displayName} effect={look.name} /></h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-zinc-400">
              <span>{p.username}</span>
              {badges.map((r) => <span key={`w-${r.name}`} className="rounded-full border border-zinc-600 bg-zinc-800/80 px-2 py-0.5 text-xs" title="Website rank"><Rich text={r.display} /></span>)}
              {p.staff && badges.length === 0 && <span className="rounded-full bg-amber-900/60 px-2 py-0.5 text-xs text-amber-200">Staff</span>}
              {look.badges.map((b) => <ShopBadge key={`pi-${b.id}`} item={b} />)}
              {x.onlineNow && <span className="rounded-full bg-emerald-900/60 px-2 py-0.5 text-xs text-emerald-200">Online now</span>}
              {ranks.map((r) => <span key={r.name}><Rich text={r.displayName} animated={r.animated} /></span>)}
            </p>
          </div>
          {mine && <div className="flex gap-2"><Link href="/profile-shop" className="btn">Profile shop</Link><Link href="/account#profile" className="btn-ghost">Edit profile</Link></div>}
        </div>
      </div>
      {p.bio && <section className="card"><p className="whitespace-pre-wrap break-words text-sm">{p.bio}</p></section>}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {p.balance !== null && <div className="card"><p className="label">{b.Many}</p><p className="text-2xl font-bold text-amber-400">{p.balance}</p></div>}
        <div className="card"><p className="label">Playtime</p><p className="text-2xl font-bold">{h}h</p></div>
        {x.playtimePlace !== null && <div className="card"><p className="label">Playtime place</p><p className="text-2xl font-bold">#{x.playtimePlace}</p><p className="text-xs text-zinc-500">of {x.players} players</p></div>}
        <div className="card"><p className="label">Purchases</p><p className="text-2xl font-bold">{x.purchases}</p></div>
        <div className="card"><p className="label">Votes</p><p className="text-2xl font-bold">{x.votes}</p></div>
        <div className="card"><p className="label">Account</p><p className="text-lg font-semibold">{x.accountType === "PREMIUM" ? "Premium" : "Offline"}</p></div>
        <div className="card"><p className="label">First seen</p><p className="text-lg font-semibold">{day(p.joinedAt)}</p></div>
        <div className="card"><p className="label">{x.onlineNow ? "Status" : "Last seen"}</p><p className="text-lg font-semibold">{x.onlineNow ? "Online now" : day(p.lastSeenAt)}</p></div>
      </section>
      <section className="card space-y-3">
        <h2 className="font-semibold">Badges</h2>
        {badges.length === 0 && ranks.length === 0 && look.badges.length === 0 && earned.length === 0 ? <p className="text-sm text-zinc-500">No badges yet.</p> : (
          <ul className="flex flex-wrap gap-2 text-sm">
            {badges.map((r) => <li key={`wb-${r.name}`} className="rounded-lg border border-zinc-700 px-2 py-1" title="Website rank"><Rich text={r.display} /> <span className="text-xs text-zinc-500">website</span></li>)}
            {ranks.map((r) => <li key={`sr-${r.name}`} className="rounded-lg border border-zinc-800 px-2 py-1" title="Server rank"><Rich text={r.displayName} animated={r.animated} /> <span className="text-xs text-zinc-500">server</span></li>)}
            {look.badges.map((b) => <li key={`sb-${b.id}`}><ShopBadge item={b} /></li>)}
            {earned.map((a) => <li key={`ea-${a.id}`}><BadgePill icon={a.icon} color={a.color} name={a.name} title={a.text} /></li>)}
          </ul>)}
        <p className="text-xs text-zinc-500">On the website since {day(x.websiteSince)}.</p>
      </section>
      <section className="card space-y-3">
        <div className="flex items-baseline justify-between"><h2 className="font-semibold">Achievements</h2><span className="text-xs text-zinc-500">{earned.length} of {achievements.length}</span></div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {earned.map((a) => <div key={a.id} className="flex items-center gap-3 rounded-lg border border-zinc-800 p-2"><BadgePill icon={a.icon} color={a.color} name={a.name} /><span className="text-xs text-zinc-400">{a.text}</span></div>)}
          {locked.map((a) => <div key={a.id} className="rounded-lg border border-zinc-800/60 p-2 opacity-80"><div className="flex items-center gap-3"><BadgePill icon={a.icon} color={a.color} name={a.name} locked /><span className="text-xs text-zinc-500">{a.text}</span></div>
            <div className="pe-progress mt-2" role="progressbar" aria-valuemin={0} aria-valuemax={a.goal} aria-valuenow={a.progress} aria-label={a.name}><i style={{ width: `${Math.round((a.progress / a.goal) * 100)}%` }} /></div>
            <p className="mt-1 text-[11px] text-zinc-500">{a.progress} / {a.goal} {a.unit}</p></div>)}
        </div>
      </section>
    </article>
  );
}
