import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../../lib/db.ts";
import { currentAuth } from "../../../../web/session.ts";
import { describeRoutes } from "../../../../api/server-api.ts";
import { Markdown } from "../../../../lib/md.tsx";
import { allDocs, findDoc, readDoc } from "../../../../services/devdocs.ts";

// Not linked from the public pages and not for search engines. Anyone who knows the address may read it; admins get a link in the admin menu.
export const metadata: Metadata = { title: "Developer docs", robots: { index: false, follow: false, nocache: true } };
export const dynamic = "force-dynamic";

export default async function DevDocs({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  if (slug && slug.length > 1) notFound();
  const auth = await currentAuth();
  const isAdmin = auth?.user.role === "ADMIN" && auth.user.status === "ACTIVE";
  const db = getPrisma();
  const entries = await allDocs(db).catch(() => [] as Awaited<ReturnType<typeof allDocs>>);
  // Visitors only get the docs an admin made public; anything else looks like it does not exist.
  const visible = entries.filter((d) => isAdmin || d.isPublic);
  if (!slug?.length && visible.length > 0 && !visible.some((d) => d.slug === "overview")) redirect(`/dev/docs/${visible[0]!.slug}`);
  if (slug && slug.length > 1) notFound();
  const wanted = slug?.[0] ?? "overview";
  const entry = visible.find((d) => d.slug === wanted);
  if (!entry) notFound();
  const doc = entry.custom ? { slug: entry.slug, title: entry.title, file: null } : findDoc(entry.slug)!;
  const body = entry.custom ? (await db.customDoc.findUnique({ where: { slug: entry.slug }, select: { body: true } }))?.body ?? null : await readDoc(findDoc(entry.slug)!);
  const routes = !entry.custom && doc.slug === "api-reference" ? describeRoutes() : null;
  return (
    <div className="grid gap-6 md:grid-cols-[14rem_1fr]">
      <nav aria-label="Developer docs" className="space-y-1 text-sm">
        <p className="label">Developer docs</p>
        {visible.map((d) => (
          <Link key={d.slug} href={`/dev/docs/${d.slug}`} className={`block rounded px-2 py-1 hover:bg-zinc-800 ${d.slug === doc.slug ? "bg-zinc-800 text-amber-400" : "text-zinc-300"}`}>{d.title}{isAdmin && !d.isPublic ? <span className="ml-1 text-xs text-zinc-500">(private)</span> : null}</Link>))}
        {isAdmin && <Link href="/admin/docs" className="mt-2 block rounded px-2 py-1 text-xs text-zinc-400 underline">Choose which docs are public</Link>}
      </nav>
      <article className="min-w-0">
        {routes ? (
          <div className="space-y-3 text-sm">
            <h1 className="text-2xl font-bold">Plugin API reference</h1>
            <p className="text-zinc-300">Generated from the checks the server really applies. Every call is <code>POST /api/server/&lt;route&gt;</code> with a signed JSON body (see <Link href="/dev/docs/api" className="underline">signing</Link>). Fields marked * are required.</p>
            <div className="overflow-x-auto"><table className="w-full">
              <thead className="text-left text-zinc-400"><tr><th className="py-1 pr-3">Route</th><th className="pr-3">Fields</th></tr></thead>
              <tbody>{routes.map((r) => (
                <tr key={r.route} className="border-t border-zinc-800 align-top">
                  <td className="py-1 pr-3 font-mono">{r.route}</td>
                  <td className="py-1">{r.fields.length === 0 ? <span className="text-zinc-500">{r.note ?? "no fields"}</span> : r.fields.map((f) => <span key={f.name} className="mr-3 inline-block"><code>{f.name}{f.required ? "*" : ""}</code> <span className="text-zinc-500">{f.type}</span></span>)}</td>
                </tr>))}</tbody></table></div>
          </div>
        ) : body ? <Markdown source={body} /> : <p className="text-sm text-zinc-400">This page could not be loaded.</p>}
      </article>
    </div>
  );
}
