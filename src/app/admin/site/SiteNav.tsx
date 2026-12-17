import Link from "next/link";

export const SITE_PAGES = [
  { key: "general", href: "/admin/site/general", label: "General", about: "Maintenance mode and who may register." },
  { key: "home", href: "/admin/site/home", label: "Home page", about: "The big title, buttons, welcome text and which parts show." },
  { key: "menu", href: "/admin/site/menu", label: "Menu", about: "Rename, reorder and hide the top menu entries." },
  { key: "texts", href: "/admin/site/texts", label: "Page texts", about: "Headings and intro texts of the shop, vote, events, news, profiles, sign in and register pages." },
  { key: "pages", href: "/admin/site/pages", label: "Your pages", about: "Write your own pages (rules, FAQ, ...) and put them in the menu." },
] as const;
export type SiteKey = (typeof SITE_PAGES)[number]["key"] | "hub";

/** The tabs on every Site settings page: one page per topic so none of them gets long. */
export function SiteNav({ current }: { current: SiteKey }) {
  return (
    <nav aria-label="Site settings" className="flex flex-wrap gap-2 border-b border-zinc-800 pb-3">
      <Link href="/admin/site" className={`rounded-lg px-3 py-1 text-sm ${current === "hub" ? "bg-amber-500/20 text-amber-300" : "text-zinc-400 hover:bg-zinc-900"}`}>All settings</Link>
      {SITE_PAGES.map((p) => <Link key={p.key} href={p.href} className={`rounded-lg px-3 py-1 text-sm ${current === p.key ? "bg-amber-500/20 text-amber-300" : "text-zinc-400 hover:bg-zinc-900"}`}>{p.label}</Link>)}
    </nav>
  );
}
