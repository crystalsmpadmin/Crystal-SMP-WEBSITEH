import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { grantCommandsOf, listRanks, revokeCommandsOf } from "../../../services/ranks.ts";
import { HOOK_HELP, HOOK_IDS, HOOK_LABELS, getRankHooks } from "../../../services/rank-hooks.ts";
import { deleteRankAction, saveRankAction, saveRankHooksAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";
import { Rich } from "../../Rich.tsx";

type R = Awaited<ReturnType<typeof listRanks>>[number];

function RankForm({ csrf, r }: { csrf: string; r?: R }) {
  return (
    <form action={saveRankAction} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="isNew" value={r ? "0" : "1"} />
      <div><label className="label">Id (small letters, e.g. vip)</label><input name="name" defaultValue={r?.name ?? ""} readOnly={Boolean(r)} className="input font-mono" required maxLength={32} pattern="[a-z0-9_\-]{1,32}" /></div>
      <div><label className="label">Priority (higher shows first)</label><input name="priority" type="number" min="-1000" max="1000" defaultValue={r?.priority ?? 0} className="input" /></div>
      <div className="sm:col-span-2"><label className="label">How it looks. Colors: &lt;red&gt;[Mod]  Gradient: &lt;gradient:#ff0000:#0000ff&gt;[Dev]  Rainbow: &lt;rainbow&gt;[Owner]  also &lt;bold&gt;, and the old &amp;6 codes</label>
        <input name="displayName" defaultValue={r?.displayName ?? ""} className="input font-mono" maxLength={120} placeholder="<gold>[VIP]" /></div>
      <div><label className="label">LuckPerms group (empty = not linked)</label><input name="lpGroup" defaultValue={r?.lpGroup ?? ""} className="input font-mono" maxLength={64} placeholder="vip" /></div>
      <div><label className="label">TAB prefix (empty = use the display name; used by the TAB automation)</label><input name="tabPrefix" defaultValue={r?.tabPrefix ?? ""} className="input font-mono" maxLength={120} placeholder="&6[VIP]" /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="animated" defaultChecked={r?.animated} /> Animated colours</label>
      <div className="sm:col-span-2"><button className="btn">{r ? "Save rank" : "Create rank"}</button></div>
    </form>
  );
}

export default async function AdminRanks({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const csrf = await csrfToken();
  const ranks = await listRanks(getPrisma());
  const hooks = await getRankHooks(getPrisma());
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="ranks" />
      <Notice ok={sp.ok} error={sp.e} />
      <form action={saveRankHooksAction} className="card space-y-4">
        <input type="hidden" name="_csrf" value={csrf} />
        <div>
          <h2 className="font-semibold">Rank automation</h2>
          <p className="text-sm text-zinc-400">When a rank is given or taken away (bought in the shop, or by /tokens admin rank give|remove), the server also runs the commands of the plugins you switch on here, in this order: LuckPerms, TAB, PlaceholderAPI, NovaVault. One command per line, up to 10 per box, without the leading /.</p>
          <p className="text-xs text-zinc-500">Placeholders: {"{player}"} {"{uuid}"} {"{rank}"} (the id) {"{display}"} (display name without colours) {"{prefix}"} (the rank's TAB prefix, or its display name) {"{lpGroup}"}. A line that needs a value the rank does not have (e.g. {"{lpGroup}"} with no LuckPerms group) is skipped for that rank.</p>
        </div>
        {HOOK_IDS.map((id) => (
          <fieldset key={id} className="space-y-2 rounded-lg border border-zinc-800 p-3">
            <legend className="px-1 font-semibold">{HOOK_LABELS[id]}</legend>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={`${id}_enabled`} defaultChecked={hooks[id].enabled} /> Run these commands</label>
            <p className="text-xs text-zinc-500">{HOOK_HELP[id]}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor={`${id}_grant`}>When a rank is given</label><textarea id={`${id}_grant`} name={`${id}_grant`} rows={3} className="input font-mono text-xs" defaultValue={hooks[id].grant.join("\n")} spellCheck={false} /></div>
              <div><label className="label" htmlFor={`${id}_revoke`}>When a rank is taken away</label><textarea id={`${id}_revoke`} name={`${id}_revoke`} rows={3} className="input font-mono text-xs" defaultValue={hooks[id].revoke.join("\n")} spellCheck={false} /></div>
            </div>
          </fieldset>))}
        <button className="btn">Save automation</button>
        <p className="text-xs text-zinc-500">The plugin only allows one LuckPerms command through its safety list: "lp user &lt;player&gt; parent add|remove &lt;group&gt;" (setting rewards.allow-rank-links). Any other lp line you add here will be refused by the server. Not tested against real TAB, PlaceholderAPI or LuckPerms.</p>
      </form>
      <section className="card space-y-3">
        <h2 className="font-semibold">New rank</h2>
        <RankForm csrf={csrf} />
      </section>
      <section className="card space-y-3">
        <h2 className="font-semibold">Ranks</h2>
        {ranks.length === 0 ? <p className="text-sm text-zinc-400">No ranks yet.</p> : ranks.map((r) => (
          <details key={r.name} className="rounded-lg border border-zinc-800 p-3">
            <summary className="cursor-pointer"><span className="mr-3 font-mono">{r.name}</span><Rich text={r.displayName} animated={r.animated} />
              <span className="ml-3 text-xs text-zinc-500">priority {r.priority} · {r.holders} player(s){r.lpGroup ? ` · LuckPerms: ${r.lpGroup}` : ""}{r.animated ? " · animated" : ""}</span></summary>
            <div className="mt-3 space-y-3">
              <RankForm csrf={csrf} r={r} />
              <div className="font-mono text-xs text-zinc-400">
                <div className="mb-1 font-sans text-zinc-500">What the server runs for this rank right now (from the automation below):</div>
                {grantCommandsOf(r, hooks).map((c, i) => <div key={`g${i}`}>on give: {c}</div>)}
                {revokeCommandsOf(r, hooks).map((c, i) => <div key={`r${i}`}>on remove: {c}</div>)}
                {grantCommandsOf(r, hooks).length + revokeCommandsOf(r, hooks).length === 0 && <div>nothing yet</div>}
              </div>
              <form action={deleteRankAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="name" value={r.name} />
                <button className="btn-danger">Delete this rank</button></form>
            </div>
          </details>))}
        <div className="rounded-lg bg-zinc-950 p-3 font-mono text-xs text-zinc-400">
          In the game: /tokens admin rank lp vip vip (link to LuckPerms group) · rank animate vip on · rank give vip Steve · rank remove vip Steve · rank list
        </div>
      </section>
    </div>
  );
}
