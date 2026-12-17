import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { activeBoost, getExtras } from "../../../services/extras.ts";
import { saveExtrasAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function AdminExtras({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { e, ok } = await searchParams;
  const c = await getExtras(getPrisma());
  const live = activeBoost(c, new Date());
  const csrf = await csrfToken();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="extras" />
      <Notice error={e} ok={ok} />
      <p className="text-sm text-zinc-400">Three optional extras. Each has its own switch. (The plugin&apos;s &quot;lite&quot; build leaves the in-game commands for the daily reward and payments out; the website side stays and does nothing unless used.)</p>
      <form action={saveExtrasAction} className="space-y-4">
        <input type="hidden" name="_csrf" value={csrf} />
        <div className="card grid gap-3 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Daily reward (/daily)</h2>
          <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="dailyOn" defaultChecked={c.dailyOn} /> Switched on</label>
          <div><label className="label" htmlFor="dailyBase">Reward on day 1</label><input id="dailyBase" name="dailyBase" type="number" min={0} defaultValue={c.dailyBase} className="input" /></div>
          <div><label className="label" htmlFor="dailyBonus">Extra for each streak day</label><input id="dailyBonus" name="dailyBonus" type="number" min={0} defaultValue={c.dailyBonus} className="input" /></div>
          <div><label className="label" htmlFor="dailyMaxStreak">Streak stops growing after (days)</label><input id="dailyMaxStreak" name="dailyMaxStreak" type="number" min={1} max={365} defaultValue={c.dailyMaxStreak} className="input" /></div>
          <p className="text-xs text-zinc-500 sm:col-span-2">A new day starts at 00:00 UTC. Missing a day starts the streak again. Players must have linked their website account.</p>
        </div>
        <div className="card grid gap-3 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Paying other players (/tokens pay)</h2>
          <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="payOn" defaultChecked={c.payOn} /> Switched on (off by default)</label>
          <div><label className="label" htmlFor="payMin">Smallest payment</label><input id="payMin" name="payMin" type="number" min={1} defaultValue={c.payMin} className="input" /></div>
          <div><label className="label" htmlFor="payDailyCap">Most one player can send in 24 hours</label><input id="payDailyCap" name="payDailyCap" type="number" min={1} defaultValue={c.payDailyCap} className="input" /></div>
          <div><label className="label" htmlFor="payFeePercent">Fee in % (0-50, rounded down, removed from the game)</label><input id="payFeePercent" name="payFeePercent" type="number" min={0} max={50} defaultValue={c.payFeePercent} className="input" /></div>
          <p className="text-xs text-zinc-500 sm:col-span-2">Both players must have linked a website account. Tokens have no real-money value; do not allow selling them for money.</p>
        </div>
        <div className="card grid gap-3 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Boost window (e.g. double tokens weekend)</h2>
          <p className="text-sm sm:col-span-2">{live ? `Running now: x${live.multiplier} until ${live.endsAt.toISOString()}` : "Not running now."}</p>
          <div><label className="label" htmlFor="boostMultiplier">Multiplier (1 to 10, e.g. 2)</label><input id="boostMultiplier" name="boostMultiplier" type="number" step="0.25" min={1} max={10} defaultValue={c.boostMultiplier} className="input" /></div>
          <div><label className="label" htmlFor="boostLabel">Banner text</label><input id="boostLabel" name="boostLabel" maxLength={40} defaultValue={c.boostLabel} className="input" /></div>
          <div><label className="label" htmlFor="boostStart">Starts (YYYY-MM-DD, UTC; empty = no boost)</label><input id="boostStart" name="boostStart" defaultValue={day(c.boostStart)} className="input" placeholder="2026-12-12" /></div>
          <div><label className="label" htmlFor="boostEnd">Last day (included)</label><input id="boostEnd" name="boostEnd" defaultValue={c.boostEnd ? day(new Date(c.boostEnd.getTime() - 1)) : ""} className="input" placeholder="2026-12-13" /></div>
          <p className="text-xs text-zinc-500 sm:col-span-2">Only playtime earnings are boosted. A banner shows on the site while it runs.</p>
        </div>
        <button className="btn">Save</button>
      </form>
    </div>
  );
}
