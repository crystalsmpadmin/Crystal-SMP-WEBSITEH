import Link from "next/link";
import { getPrisma } from "../../../lib/db.ts";
import { getSiteConfig, listSitePages } from "../../../services/site-config.ts";
import { AdminNav } from "../AdminNav.tsx";
import { SITE_PAGES, SiteNav } from "./SiteNav.tsx";
import { adminOnly } from "./guard.ts";

export default async function SiteHub() {
  await adminOnly();
  const db = getPrisma();
  const [c, pages] = await Promise.all([getSiteConfig(db), listSitePages(db)]);
  const status: Record<string, string> = {
    general: c.general.maintenance ? "Maintenance mode is ON" : c.general.registrationOpen ? "Site open, registration open" : "Site open, registration closed",
    home: [c.home.title || c.home.tagline ? "custom text" : "template text", c.home.showTopHolders ? `top ${c.home.topCount}` : "top list hidden"].join(", "),
    menu: c.hiddenNav.length ? `${c.hiddenNav.length} hidden` : "everything shown",
    texts: "headings and intros of 7 pages",
    pages: pages.length === 0 ? "none yet" : `${pages.length} page${pages.length === 1 ? "" : "s"}, ${pages.filter((p) => p.published).length} published`,
  };
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="site" />
      <SiteNav current="hub" />
      <p className="text-sm text-zinc-400">Everything about how the website reads and behaves, one page per topic. Colours, logo and themes are in <Link href="/admin/appearance" className="underline">Appearance</Link> and <Link href="/admin/themes" className="underline">Themes</Link>; the currency name, footer and extra links are in <Link href="/admin/branding" className="underline">Branding</Link>; the shop, ranks, events and codes have their own pages in the menu above.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {SITE_PAGES.map((p) => (
          <Link key={p.key} href={p.href} className="card block hover:border-amber-500/60">
            <h2 className="font-semibold">{p.label}</h2>
            <p className="mt-1 text-sm text-zinc-400">{p.about}</p>
            <p className="mt-2 text-xs text-amber-400">{status[p.key]}</p>
          </Link>))}
      </div>
    </div>
  );
}
