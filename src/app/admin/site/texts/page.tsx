import { getPrisma } from "../../../../lib/db.ts";
import { AdminNav } from "../../AdminNav.tsx";
import { Notice } from "../../../Notice.tsx";
import { SiteNav } from "../SiteNav.tsx";
import { adminOnly } from "../guard.ts";
import { TEXT_FIELDS, getSiteConfig } from "../../../../services/site-config.ts";
import { saveSiteTextsAction } from "../../../actions.ts";

export default async function SiteTexts({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { csrf } = await adminOnly();
  const { e, ok } = await searchParams;
  const t = (await getSiteConfig(getPrisma())).texts;
  const pages = [...new Set(TEXT_FIELDS.map((f) => f.page))];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="site" />
      <SiteNav current="texts" />
      <Notice error={e} ok={ok} />
      <form action={saveSiteTextsAction} className="space-y-6">
        <input type="hidden" name="_csrf" value={csrf} />
        <p className="text-sm text-zinc-400">The heading of each page and an optional text under it. Clear a heading to get the original back. Colour codes like <code>&amp;6</code> work. Names of products, news and events are written where you make them.</p>
        {pages.map((pg) => (
          <section key={pg} className="card space-y-3">
            <h2 className="font-semibold">{pg} page</h2>
            {TEXT_FIELDS.filter((f) => f.page === pg).map((f) => (
              <div key={f.key}><label className="label" htmlFor={f.key}>{f.label}{f.def ? ` (original: "${f.def}")` : " (empty = nothing)"}</label>
                {f.multi ? <textarea id={f.key} name={f.key} rows={2} maxLength={f.max} defaultValue={t[f.key]} className="input" /> : <input id={f.key} name={f.key} maxLength={f.max} defaultValue={t[f.key]} className="input" />}</div>))}
          </section>))}
        <button className="btn">Save page texts</button>
      </form>
    </div>
  );
}
