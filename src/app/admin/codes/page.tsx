import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { listCodes, MAX_CODES_AT_ONCE } from "../../../services/codes.ts";
import { getBranding } from "../../../services/branding.ts";
import { voucherLink } from "../../../lib/voucher-link.ts";
import { codeToggleAction, createCodesAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";
import { headers } from "next/headers";

export default async function AdminCodes({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { e, ok } = await searchParams;
  const db = getPrisma();
  const [codes, events, brand] = await Promise.all([listCodes(db, 100), db.shopEvent.findMany({ orderBy: { createdAt: "desc" }, select: { slug: true, name: true, tokenName: true } }), getBranding(db)]);
  const csrf = await csrfToken();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : "";
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="codes" />
      <Notice error={e} ok={ok} />
      <p className="text-sm text-zinc-400">Make redeem codes without needing an event. Pick which currency a code gives: your main currency ({brand.currencyMany}) or an event&apos;s own currency. Players type <code>/redeem CODE</code> in game or paste it on the Events page. Each player can use a code once.</p>
      <form action={createCodesAction} className="card grid gap-3 sm:grid-cols-2">
        <input type="hidden" name="_csrf" value={csrf} />
        <div><label className="label" htmlFor="currency">Currency</label>
          <select id="currency" name="currency" className="input" defaultValue="main">
            <option value="main">{brand.currencyMany} (main)</option>
            {events.map((ev) => <option key={ev.slug} value={ev.slug}>{ev.tokenName} ({ev.name} event)</option>)}
          </select></div>
        <div><label className="label" htmlFor="amount">Amount each player gets</label><input id="amount" name="amount" type="number" min={1} defaultValue={10} className="input" required /></div>
        <div><label className="label" htmlFor="code">Your own code (empty = random)</label><input id="code" name="code" className="input font-mono" maxLength={40} placeholder="WELCOME2026" autoComplete="off" /></div>
        <div><label className="label" htmlFor="count">…or how many random codes (max {MAX_CODES_AT_ONCE})</label><input id="count" name="count" type="number" min={1} max={MAX_CODES_AT_ONCE} defaultValue={1} className="input" /></div>
        <div><label className="label" htmlFor="maxUses">How many different players can use each code</label><input id="maxUses" name="maxUses" type="number" min={1} defaultValue={1} className="input" /></div>
        <div><label className="label" htmlFor="expiresAt">Stops working on (optional, e.g. 2026-12-31)</label><input id="expiresAt" name="expiresAt" className="input" placeholder="2026-12-31" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="note">Note for yourself (optional)</label><input id="note" name="note" className="input" maxLength={120} /></div>
        <div className="sm:col-span-2"><button className="btn">Make code(s)</button></div>
      </form>
      <div className="card overflow-x-auto">
        <h2 className="mb-2 font-semibold">Codes</h2>
        {codes.length === 0 ? <p className="text-sm text-zinc-400">No codes yet.</p> : (
          <table className="w-full text-sm"><thead className="text-left text-zinc-500"><tr><th>Code</th><th>Gives</th><th>Used</th><th>Ends</th><th>Link</th><th /></tr></thead>
            <tbody>{codes.map((c) => (
              <tr key={c.id} className={`border-t border-zinc-800 ${c.enabled ? "" : "opacity-50"}`}>
                <td className="py-1 font-mono">{c.code}{c.note && <span className="block font-sans text-xs text-zinc-500">{c.note}</span>}</td>
                <td>{c.amount} {c.event?.tokenName ?? brand.currencyMany}</td>
                <td>{c.uses}/{c.maxUses}</td>
                <td>{c.expiresAt ? c.expiresAt.toISOString().slice(0, 10) : "-"}</td>
                <td className="max-w-[16rem] truncate text-xs text-zinc-400">{origin ? voucherLink(origin, c.code) : ""}</td>
                <td className="whitespace-nowrap text-right">
                  <form action={codeToggleAction} className="inline"><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="enable" value={c.enabled ? "0" : "1"} /><button className="btn-ghost">{c.enabled ? "Switch off" : "Switch on"}</button></form>
                  <form action={codeToggleAction} className="inline"><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="delete" value="1" /><button className="btn-ghost text-red-400">Delete</button></form>
                </td>
              </tr>))}</tbody></table>)}
      </div>
    </div>
  );
}
