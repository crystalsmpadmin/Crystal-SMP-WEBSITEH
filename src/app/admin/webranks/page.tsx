import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { ADMIN_RANK, listWebRanks } from "../../../services/web-ranks.ts";
import { deleteWebRankAction, giveWebRankAction, saveWebRankAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";
import { Rich } from "../../Rich.tsx";

export const dynamic = "force-dynamic";

export default async function AdminWebRanks({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const csrf = await csrfToken();
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const ranks = await listWebRanks(getPrisma());
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="webranks" />
      <Notice ok={sp.ok} error={sp.e} />

      <section className="card space-y-3">
        <h2 className="font-semibold">Website ranks (badges on profiles)</h2>
        <p className="text-sm text-zinc-400">
          These belong to the <strong>website</strong>, not to the Minecraft server (the ranks on the Ranks page are the server ones). They show as badges on a player&apos;s profile and in the profile list.
          <code className="mx-1">{ADMIN_RANK.name}</code> is built in: giving it makes the player a website admin. <strong>Counts as staff</strong> lets that badge&apos;s owners use moving profile pictures.
          In game: <code>/tokens admin webrank give &lt;player&gt; &lt;rank&gt;</code>, <code>remove</code>, <code>list</code>.
        </p>
        <ul className="space-y-1 text-sm">
          {ranks.map((r) => (
            <li key={r.name} className="flex flex-wrap items-center gap-3">
              <span className="w-28 font-mono text-zinc-400">{r.name}</span>
              <span className="min-w-24"><Rich text={r.display} /></span>
              <span className="text-xs text-zinc-500">priority {r.priority}{r.staff ? ", counts as staff" : ""}{r.name === ADMIN_RANK.name ? ", website admin role" : r.builtin ? ", built in" : ""}</span>
              {!r.builtin && <form action={deleteWebRankAction}>{hidden}<input type="hidden" name="name" value={r.name} /><button className="btn-ghost text-red-400">Delete</button></form>}
            </li>))}
        </ul>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Make or change a website rank</h2>
        <form action={saveWebRankAction} className="grid gap-3 sm:grid-cols-2">{hidden}
          <div><label className="label" htmlFor="wr-name">Id (small letters, e.g. helper; an existing id is changed)</label><input id="wr-name" name="name" className="input font-mono" required maxLength={32} pattern="[a-zA-Z0-9_\-]{1,32}" /></div>
          <div><label className="label" htmlFor="wr-prio">Priority (higher shows first)</label><input id="wr-prio" name="priority" type="number" min="-1000" max="1000" defaultValue={10} className="input" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="wr-disp">Badge text. Colours: &lt;green&gt;Helper, &lt;gradient:#ff0000:#0000ff&gt;Builder&lt;/gradient&gt;, &amp;6Gold</label><input id="wr-disp" name="display" className="input font-mono" required maxLength={120} placeholder="<green>Helper" /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="staff" /> Counts as staff (moving profile pictures)</label>
          <div className="sm:col-span-2"><button className="btn">Save website rank</button></div>
        </form>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Give or take a website rank</h2>
        <p className="text-sm text-zinc-400">The player needs a linked website account first. Same as the in-game command.</p>
        <form action={giveWebRankAction} className="grid gap-3 sm:grid-cols-4">{hidden}
          <div><label className="label" htmlFor="gw-player">Player</label><input id="gw-player" name="player" className="input font-mono" required maxLength={16} pattern="[A-Za-z0-9_]{1,16}" /></div>
          <div><label className="label" htmlFor="gw-rank">Rank</label>
            <select id="gw-rank" name="rank" className="input">{ranks.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}</select></div>
          <div><label className="label" htmlFor="gw-mode">Do</label>
            <select id="gw-mode" name="mode" className="input"><option value="give">Give</option><option value="remove">Take away</option></select></div>
          <div className="flex items-end"><button className="btn w-full">Apply</button></div>
        </form>
      </section>
    </div>
  );
}
