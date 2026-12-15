import Link from "next/link";

type Current = "overview" | "shop" | "appearance" | "ranks" | "events" | "themes" | "templates" | "embed" | "uptime" | "console" | "news" | "health" | "branding" | "codes" | "extras" | "license" | "docs" | "webranks" | "profileshop" | "site";

/** The admin menu, in groups so it stays readable: what players buy, how the website looks and reads, and the server side. */
const GROUPS: { title: string; items: [href: string, key: Current, label: string][] }[] = [
  { title: "Shop & players", items: [["/admin", "overview", "Overview"], ["/admin/shop", "shop", "Shop items"], ["/admin/ranks", "ranks", "Ranks"], ["/admin/webranks", "webranks", "Web ranks"], ["/admin/profile-shop", "profileshop", "Profile shop"], ["/admin/events", "events", "Events"], ["/admin/codes", "codes", "Codes"], ["/admin/extras", "extras", "Extras"]] },
  { title: "Website", items: [["/admin/site", "site", "Site settings"], ["/admin/appearance", "appearance", "Appearance"], ["/admin/branding", "branding", "Branding"], ["/admin/themes", "themes", "Themes"], ["/admin/templates", "templates", "Templates"], ["/admin/news", "news", "News"], ["/admin/docs", "docs", "Docs access"], ["/admin/embed", "embed", "Embed"]] },
  { title: "Server & license", items: [["/admin/uptime", "uptime", "Uptime"], ["/admin/console", "console", "Console"], ["/admin/health", "health", "Health"], ["/admin/license", "license", "License"]] },
];

export function AdminNav({ current }: { current: Current }) {
  return (
    <div className="mb-6 space-y-1">
      {GROUPS.map((g) => (
        <div key={g.title} className="flex flex-wrap items-center gap-2">
          <span className="w-full sm:w-32 shrink-0 text-[11px] uppercase tracking-wider text-zinc-500">{g.title}</span>
          {g.items.map(([href, key, label]) => (
            <Link key={key} href={href} className={`rounded-lg px-3 py-1 text-sm ${current === key ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:bg-zinc-900"}`}>{label}</Link>))}
          {g.title === "Server & license" && <Link href="/dev/docs" className="rounded-lg px-3 py-1 text-sm text-zinc-400 hover:bg-zinc-900">Dev docs</Link>}
        </div>))}
    </div>
  );
}
