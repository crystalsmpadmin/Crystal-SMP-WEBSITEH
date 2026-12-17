import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPrisma } from "../../../lib/db.ts";
import { Markdown } from "../../../lib/md.tsx";
import { currentAuth } from "../../../web/session.ts";
import { getPageBySlug, getPublishedPage } from "../../../services/site-config.ts";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = await getPublishedPage(getPrisma(), (await params).slug).catch(() => null);
  return { title: page?.title ?? "Page" };
}

/** A page an admin wrote (Admin > Site settings > Your pages). Visitors only ever get published pages; admins can also preview drafts. */
export default async function SitePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = getPrisma();
  const auth = await currentAuth().catch(() => null);
  const isAdmin = auth?.user.role === "ADMIN" && auth.user.status === "ACTIVE";
  const page = isAdmin ? await getPageBySlug(db, slug).catch(() => null) : await getPublishedPage(db, slug).catch(() => null);
  if (!page) notFound();
  return (
    <article className="space-y-4">
      {!page.published && <p className="rounded border border-amber-700 bg-amber-950 px-3 py-2 text-sm text-amber-200">Draft: only admins can see this page.</p>}
      <h1 className="text-2xl font-bold">{page.title}</h1>
      <Markdown source={page.body} />
    </article>
  );
}
