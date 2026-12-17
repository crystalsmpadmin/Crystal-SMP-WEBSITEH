import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { CUSTOM_DOC_BODY_MAX, DEV_DOCS, getPublicDocs, listCustomDocs } from "../../../services/devdocs.ts";
import { deleteCustomDocAction, saveCustomDocAction, savePublicDocsAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export const dynamic = "force-dynamic";

export default async function AdminDocs({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const csrf = await csrfToken();
  const pub = await getPublicDocs(getPrisma()).catch(() => ["credits"]);
  const mine = await listCustomDocs(getPrisma()).catch(() => []);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="docs" />
      <Notice ok={sp.ok} error={sp.e} />
      <section className="card space-y-3">
        <h2 className="font-semibold">Who can read the docs</h2>
        <p className="text-sm text-zinc-400">Admins can always read every page of the <Link href="/dev/docs" className="underline">developer docs</Link>. Tick the pages that ordinary visitors and players may read too. Pages you leave unticked look like they do not exist to everyone else. On the docs, visitors can try every theme.</p>
        <form action={savePublicDocsAction} className="space-y-2">
          <input type="hidden" name="_csrf" value={csrf} />
          {DEV_DOCS.map((d) => (
            <label key={d.slug} className="flex items-center gap-2 text-sm"><input type="checkbox" name={`doc_${d.slug}`} defaultChecked={pub.includes(d.slug)} /> {d.title} <span className="text-xs text-zinc-500">/dev/docs/{d.slug}</span></label>))}
          <p className="text-xs text-zinc-500">Some pages describe your setup (deploy, plugin, API signing). Make those public only if you want everyone to read them.</p>
          <button className="btn">Save</button>
        </form>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Pages you wrote</h2>
        <p className="text-sm text-zinc-400">Write your own pages for the docs (rules, how-tos, notes for your staff). Simple formatting: <code># Heading</code>, <code>## Smaller heading</code>, <code>- list</code>, <code>**bold**</code>, <code>`code`</code>, <code>[text](https://link)</code>. Tick &quot;Public&quot; to let everyone read a page; otherwise only admins can.</p>
        {mine.map((d) => (
          <details key={d.slug} className="rounded border border-zinc-800 p-3">
            <summary className="cursor-pointer text-sm">{d.title} <span className="text-xs text-zinc-500">/dev/docs/{d.slug} · {d.isPublic ? "public" : "private"}</span></summary>
            <form action={saveCustomDocAction} className="mt-3 space-y-2"><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="slug" value={d.slug} />
              <input name="title" defaultValue={d.title} className="input" maxLength={80} required aria-label="Title" />
              <textarea name="body" defaultValue={d.body} className="input min-h-48 font-mono text-xs" maxLength={CUSTOM_DOC_BODY_MAX} required aria-label="Page text" />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPublic" defaultChecked={d.isPublic} /> Public (everyone can read it)</label>
              <button className="btn">Save page</button>
            </form>
            <form action={deleteCustomDocAction} className="mt-2"><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="slug" value={d.slug} /><button className="btn-ghost text-red-400">Delete page</button></form>
          </details>))}
        <form action={saveCustomDocAction} className="space-y-2"><input type="hidden" name="_csrf" value={csrf} />
          <h3 className="text-sm font-semibold">New page</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <div><label className="label" htmlFor="cd-title">Title</label><input id="cd-title" name="title" className="input" maxLength={80} required /></div>
            <div><label className="label" htmlFor="cd-slug">Address (small letters, digits, -)</label><input id="cd-slug" name="slug" className="input font-mono" maxLength={40} required pattern="[a-z0-9][a-z0-9\-]{0,39}" placeholder="server-rules" /></div>
          </div>
          <label className="label" htmlFor="cd-body">Text</label>
          <textarea id="cd-body" name="body" className="input min-h-40 font-mono text-xs" maxLength={CUSTOM_DOC_BODY_MAX} required />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPublic" /> Public (everyone can read it)</label>
          <button className="btn">Create page</button>
        </form>
      </section>
    </div>
  );
}
