import { getPrisma } from "../../../../lib/db.ts";
import { AdminNav } from "../../AdminNav.tsx";
import { Notice } from "../../../Notice.tsx";
import { SiteNav } from "../SiteNav.tsx";
import { adminOnly } from "../guard.ts";
import Link from "next/link";
import { PAGE_BODY_MAX, getSitePage, listSitePages } from "../../../../services/site-config.ts";
import { deleteSitePageAction, saveSitePageAction } from "../../../actions.ts";

export default async function SitePages({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string; edit?: string }> }) {
  const { csrf } = await adminOnly();
  const { e, ok, edit } = await searchParams;
  const db = getPrisma();
  const [pages, editing] = await Promise.all([listSitePages(db), edit ? getSitePage(db, edit) : Promise.resolve(null)]);
  const p = editing;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="site" />
      <SiteNav current="pages" />
      <Notice error={e} ok={ok} />
      <section className="card space-y-2">
        <h2 className="font-semibold">Your pages</h2>
        <p className="text-sm text-zinc-400">Pages you write yourself, shown at <code>/p/address</code>. A page can be a draft (only you can see it) or published, and can get a button in the top menu.</p>
        {pages.length === 0 ? <p className="text-sm text-zinc-500">No pages yet. Write the first one below.</p> : (
          <ul className="divide-y divide-zinc-800 text-sm">{pages.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="font-medium">{x.title}</span>
              <span className="text-xs text-zinc-500">/p/{x.slug} · {x.published ? "published" : "draft"}{x.inMenu ? " · in menu" : ""}</span>
              <span className="flex-1" />
              <Link href={`/p/${x.slug}`} className="text-xs underline">View</Link>
              <Link href={`/admin/site/pages?edit=${x.id}`} className="text-xs underline">Edit</Link>
              <form action={deleteSitePageAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="id" value={x.id} /><button className="text-xs text-red-400 underline">Delete</button></form>
            </li>))}</ul>)}
      </section>
      <section className="card space-y-3" id="editor">
        <h2 className="font-semibold">{p ? `Edit: ${p.title}` : "New page"}</h2>
        <form action={saveSitePageAction} className="space-y-3">
          <input type="hidden" name="_csrf" value={csrf} />
          {p && <input type="hidden" name="id" value={p.id} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="sp-title">Title</label><input id="sp-title" name="title" required maxLength={80} defaultValue={p?.title ?? ""} className="input" /></div>
            <div><label className="label" htmlFor="sp-slug">Address (small letters, digits, -)</label><input id="sp-slug" name="slug" required maxLength={40} pattern="[a-z0-9][a-z0-9\-]{0,39}" defaultValue={p?.slug ?? ""} placeholder="server-rules" className="input font-mono" /></div>
          </div>
          <div><label className="label" htmlFor="sp-body">Text. Simple formatting: ## Heading, ### Smaller heading, - list, **bold**, `code`, [text](https://link)</label>
            <textarea id="sp-body" name="body" required maxLength={PAGE_BODY_MAX} defaultValue={p?.body ?? ""} className="input min-h-56 font-mono text-xs" /></div>
          <div className="flex flex-wrap items-center gap-5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="published" value="1" defaultChecked={p ? p.published : true} /> Published (untick for a draft)</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="inMenu" value="1" defaultChecked={p?.inMenu ?? false} /> Show in the top menu</label>
            <label className="flex items-center gap-2">Menu order <input name="sortOrder" type="number" min={-999} max={999} defaultValue={p?.sortOrder ?? 0} className="input !py-1 w-20" /></label>
          </div>
          <div className="flex gap-3"><button className="btn">{p ? "Save changes" : "Create page"}</button>{p && <Link href="/admin/site/pages" className="btn-ghost">Cancel</Link>}</div>
        </form>
      </section>
    </div>
  );
}
