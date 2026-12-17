import { getPrisma } from "../../../../lib/db.ts";
import { AdminNav } from "../../AdminNav.tsx";
import { Notice } from "../../../Notice.tsx";
import { SiteNav } from "../SiteNav.tsx";
import { adminOnly } from "../guard.ts";
import { getSiteConfig } from "../../../../services/site-config.ts";
import { getTemplate, TEMPLATES } from "../../../../services/templates.ts";
import { saveSiteHomeAction } from "../../../actions.ts";

export default async function SiteHome({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { csrf } = await adminOnly();
  const { e, ok } = await searchParams;
  const db = getPrisma();
  const [{ home: h }, tpl] = await Promise.all([getSiteConfig(db), getTemplate(db).catch(() => null)]);
  const t = tpl ?? TEMPLATES[0]!;
  const check = (name: string, label: string, on: boolean) => <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={name} value="1" defaultChecked={on} /> {label}</label>;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="site" />
      <SiteNav current="home" />
      <Notice error={e} ok={ok} />
      <form action={saveSiteHomeAction} className="space-y-6">
        <input type="hidden" name="_csrf" value={csrf} />
        <section className="card space-y-3">
          <h2 className="font-semibold">Top of the home page</h2>
          <p className="text-sm text-zinc-400">Leave a box empty to use the wording of your chosen <a href="/admin/templates" className="underline">template</a> (shown as the grey example). <code>{"{every}"}</code>, <code>{"{server}"}</code> and the currency name are filled in automatically.</p>
          <div><label className="label" htmlFor="eyebrow">Small line above the title</label><input id="eyebrow" name="eyebrow" maxLength={60} defaultValue={h.eyebrow} placeholder={t.eyebrow} className="input" /></div>
          <div><label className="label" htmlFor="title">Big title (up to 3 words; the last one shimmers)</label><input id="title" name="title" maxLength={40} defaultValue={h.title} placeholder={t.words.join(" ")} className="input" /></div>
          <div><label className="label" htmlFor="tagline">Tagline</label><textarea id="tagline" name="tagline" rows={2} maxLength={300} defaultValue={h.tagline} placeholder={t.tagline} className="input" /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="primaryLabel">Main button (goes to Register)</label><input id="primaryLabel" name="primaryLabel" maxLength={30} defaultValue={h.primaryLabel} placeholder={t.primary} className="input" /></div>
            <div><label className="label" htmlFor="secondaryLabel">Second button (goes to the Shop)</label><input id="secondaryLabel" name="secondaryLabel" maxLength={30} defaultValue={h.secondaryLabel} placeholder={t.secondary} className="input" /></div>
          </div>
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">Welcome text</h2>
          <p className="text-sm text-zinc-400">An extra box under the top part, for rules, news or a greeting. Empty = no box. Colour codes like <code>&amp;6</code> and <code>{"<gradient:red:blue>text</gradient>"}</code> work.</p>
          <textarea name="welcome" rows={4} maxLength={600} defaultValue={h.welcome} aria-label="Welcome text" className="input" />
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">What shows on the home page</h2>
          {check("showEventBanner", "The banner when an event is live", h.showEventBanner)}
          {check("showServerStatus", "Server address and live status", h.showServerStatus)}
          {check("showHowItWorks", "The \"How it works\" steps", h.showHowItWorks)}
          <div><label className="label" htmlFor="howTitle">Heading of the steps (empty = &quot;How it works&quot;)</label><input id="howTitle" name="howTitle" maxLength={60} defaultValue={h.howTitle} className="input" /></div>
          {check("showTopHolders", "The top list", h.showTopHolders)}
          <div><label className="label" htmlFor="topCount">How many players the top list shows (3 to 25)</label><input id="topCount" name="topCount" type="number" min={3} max={25} defaultValue={h.topCount} className="input w-32" /></div>
        </section>
        <button className="btn">Save home page</button>
      </form>
    </div>
  );
}
