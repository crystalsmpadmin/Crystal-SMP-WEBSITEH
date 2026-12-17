import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { MAX_LINKS, NAV_KEYS, getBranding } from "../../../services/branding.ts";
import { saveBrandingAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

const NAV_LABEL: Record<string, string> = { shop: "Shop", vote: "Vote", events: "Events", news: "News", profiles: "Profiles", "profile-shop": "Profile shop" };

export default async function AdminBranding({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { e, ok } = await searchParams;
  const b = await getBranding(getPrisma());
  const csrf = await csrfToken();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="branding" />
      <Notice error={e} ok={ok} />
      <p className="text-sm text-zinc-400">Make the site yours. The site name, logo, tab icon, background and theme are on the <a href="/admin/appearance">Appearance</a> page; the Discord link and server address are on the <a href="/admin">Overview</a> page. Here: what your currency is called, the footer, the menu, and extra links.</p>
      <form action={saveBrandingAction} className="card space-y-4">
        <input type="hidden" name="_csrf" value={csrf} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="currencyOne">Currency name, one</label><input id="currencyOne" name="currencyOne" defaultValue={b.currencyOne} className="input" required maxLength={24} /><p className="mt-1 text-xs text-zinc-500">For example: token, coin, gem, credit</p></div>
          <div><label className="label" htmlFor="currencyMany">Currency name, many</label><input id="currencyMany" name="currencyMany" defaultValue={b.currencyMany} className="input" required maxLength={24} /><p className="mt-1 text-xs text-zinc-500">For example: tokens, coins, gems, credits</p></div>
        </div>
        <div><label className="label" htmlFor="serverName">Your Minecraft server&apos;s name (optional)</label><input id="serverName" name="serverName" defaultValue={b.serverName} className="input" maxLength={40} /></div>
        <div><label className="label" htmlFor="description">Short description (search engines, link previews)</label><input id="description" name="description" defaultValue={b.description} className="input" maxLength={200} /></div>
        <div><label className="label" htmlFor="footer">Footer text (empty = none)</label><input id="footer" name="footer" defaultValue={b.footer} className="input" maxLength={200} placeholder="© 2026 My Server. Not affiliated with Mojang." /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="poweredBy" value="1" defaultChecked={b.poweredBy} /> Show the small &quot;Powered by NovaVault&quot; line</label>
        <fieldset>
          <legend className="label">Menu: tick what to hide</legend>
          <div className="flex flex-wrap gap-4 text-sm">{NAV_KEYS.map((k) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="hiddenNav" value={k} defaultChecked={b.hiddenNav.includes(k)} /> {NAV_LABEL[k]}</label>)}</div>
          <p className="mt-1 text-xs text-zinc-500">Hiding only removes the menu button. The page itself still works if someone knows the address.</p>
        </fieldset>
        <div><label className="label" htmlFor="links">Extra menu links (up to {MAX_LINKS}), one per line:  Label | https://address</label>
          <textarea id="links" name="links" rows={4} className="input" defaultValue={b.links.map((l) => `${l.label} | ${l.url}`).join("\n")} placeholder={"Rules | https://example.com/rules\nWiki | https://example.com/wiki"} /></div>
        <button className="btn">Save branding</button>
      </form>
      <p className="text-sm text-zinc-500">The in-game messages and command names are changed in the plugin&apos;s <code>config.yml</code> (see the developer docs).</p>
    </div>
  );
}
