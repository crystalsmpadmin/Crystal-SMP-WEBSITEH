import "./globals.css";
import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { getPrisma } from "../lib/db.ts";
import { ALL_THEMES, STATIC_THEMES, ANIMATED_THEMES, docsTheme, effectiveTheme, getAppearance, type Appearance } from "../services/appearance.ts";
import { COLOR_KEYS, COLOR_LABELS, type ThemeColors, listBuiltinOverrides, listCustomThemes, mineCode, parseMine, themeVars } from "../services/themes.ts";
import { currentAuth, csrfToken } from "../web/session.ts";
import { getDiscordUrl } from "../services/server-info.ts";
import { BRANDING_DEFAULTS, getBranding } from "../services/branding.ts";
import { getLicenseStatus, licenseRequired, reasonText } from "../services/license.ts";
import { currentBoost } from "../services/extras.ts";
import { MAINTENANCE_FALLBACK, buildMenu, getSiteConfig, menuPages } from "../services/site-config.ts";
import { Rich } from "./Rich.tsx";
import { Announcements } from "./Announcements.tsx";
import { logoutAction, setDocsThemeAction, setMyThemeAction, setThemeAction } from "./actions.ts";

export async function generateMetadata(): Promise<Metadata> {
  const look = await getAppearance(getPrisma()).catch(() => null);
  const brand = await getBranding(getPrisma()).catch(() => BRANDING_DEFAULTS);
  return { title: look?.siteName || "NovaVault", description: brand.description, icons: { icon: look?.faviconUrl || "/default-icon.svg" } };
}
export const dynamic = "force-dynamic";

const FALLBACK: Appearance = { siteName: "NovaVault", logoUrl: null, backgroundUrl: null, defaultTheme: "dark" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const auth = await currentAuth().catch(() => null);
  const csrf = auth ? await csrfToken() : "";
  const look = await getAppearance(getPrisma()).catch(() => FALLBACK);
  const brand = await getBranding(getPrisma()).catch(() => BRANDING_DEFAULTS);
  const site = await getSiteConfig(getPrisma()).catch(() => null);
  const menu = site ? buildMenu(site.menu, brand.hiddenNav, await menuPages(getPrisma()).catch(() => [])) : buildMenu({ labels: {}, order: ["shop", "vote", "events", "news", "profiles", "profile-shop"] }, brand.hiddenNav, []);
  const discordOn = !!(await getDiscordUrl(getPrisma()).catch(() => ""));
  const isAdmin = auth?.user.role === "ADMIN";
  const lic = await getLicenseStatus(getPrisma());
  const path = (await headers()).get("x-pathname") ?? "/";
  // Without a valid license only the places an owner needs to fix it stay open.
  const openWithoutLicense = /^\/(admin|login|register|dev\/docs)(\/|$)/.test(path);
  const required = licenseRequired();
  const blocked = required && !lic.licensed && !openWithoutLicense;
  // Maintenance mode (Admin > Site settings > General): visitors only get the message; the sign-in page stays open for the admins.
  const maintenance = !!site?.general.maintenance;
  const inMaintenance = maintenance && !isAdmin && !/^\/login(\/|$)/.test(path);
  const jar = await cookies();   // set by proxy.ts, and only for messages this site signed
  const boost = await currentBoost(getPrisma()).catch(() => null);
  const customs = await listCustomThemes(getPrisma()).catch(() => []);
  const mine = parseMine(jar.get("ts_mine")?.value);
  const askedTheme = jar.get("ts_theme")?.value;
  const onDocs = /^\/dev\/docs(\/|$)/.test(path);   // the docs let everybody try every theme (own cookie, only read here)
  const docsPick = onDocs ? docsTheme(jar.get("ts_doctheme")?.value, customs.map((c) => c.id), !!mine) : undefined;
  const theme = docsPick ?? (askedTheme === "mine" && mine ? "mine" : effectiveTheme(askedTheme, look.defaultTheme, isAdmin, customs.map((c) => ({ id: c.id, animated: c.fx !== "none" }))));
  const custom = customs.find((c) => c.id === theme);
  const overrides: Record<string, ThemeColors> = await listBuiltinOverrides(getPrisma()).catch(() => ({}));
  const colors = theme === "mine" ? mine : custom?.colors ?? overrides[theme];
  const htmlStyle = colors ? (themeVars(colors, custom ? { fx1: custom.fx1, fx2: custom.fx2 } : undefined) as CSSProperties) : undefined;
  const editColors = mine ?? custom?.colors ?? { bg: "#0f1115", card: "#181b22", line: "#2f3542", text: "#f2f4f8", muted: "#8b93a7", accent: "#fbbf24" };
  const bgStyle = look.backgroundUrl ? ({ "--bg-image": `url("${look.backgroundUrl}")` } as CSSProperties) : undefined;
  const choices: readonly string[] = isAdmin || onDocs ? ALL_THEMES : STATIC_THEMES;
  const pickTheme = onDocs ? setDocsThemeAction : setThemeAction;
  return (
    <html lang="en" data-theme={theme} data-fx={custom?.fx ?? "none"} style={htmlStyle}>
      <body className={look.backgroundUrl ? "has-bg" : undefined} style={bgStyle}>
        <header className="border-b border-zinc-800">
          <nav className="mx-auto flex max-w-4xl flex-wrap items-center gap-4 px-4 py-3 text-sm">
            <Link href="/" className="flex items-center gap-2 font-bold text-zinc-100">
              {look.logoUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={look.logoUrl} alt="" className="h-7 w-auto" referrerPolicy="no-referrer" />}
              <span>{look.siteName}</span>
            </Link>
            {menu.map((m) => <Link key={m.key} href={m.href}>{m.label}</Link>)}
            {discordOn && <a href="/discord">Discord</a>}
            {brand.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>)}
            <span className="flex-1" />
            <details className="relative">
              <summary className="btn-ghost cursor-pointer list-none">{onDocs ? "Theme (all)" : "Theme"}</summary>
              <div className="absolute right-0 z-10 mt-2 w-56 space-y-1 rounded-lg border border-zinc-700 bg-zinc-900 p-2 shadow-lg">
                {onDocs && <form action={setDocsThemeAction}><input type="hidden" name="theme" value="" /><button className="w-full rounded px-2 py-1 text-left text-sm text-zinc-400 hover:bg-zinc-800">Use the site's theme</button></form>}
                {choices.map((t) => (
                  <form key={t} action={pickTheme}><input type="hidden" name="theme" value={t} />
                    <button className={`w-full rounded px-2 py-1 text-left text-sm hover:bg-zinc-800 ${t === theme ? "text-amber-400" : "text-zinc-300"}`}>
                      {t[0]!.toUpperCase() + t.slice(1)}{(ANIMATED_THEMES as readonly string[]).includes(t) ? " (animated)" : ""}
                    </button></form>))}
                {customs.filter((c) => c.fx === "none" || isAdmin || onDocs).map((c) => (
                  <form key={c.id} action={pickTheme}><input type="hidden" name="theme" value={c.id} />
                    <button className={`w-full rounded px-2 py-1 text-left text-sm hover:bg-zinc-800 ${c.id === theme ? "text-amber-400" : "text-zinc-300"}`}>{c.name}{c.fx !== "none" ? " (animated)" : ""}</button></form>))}
                <details className="border-t border-zinc-800 pt-1">
                  <summary className={`cursor-pointer rounded px-2 py-1 text-sm hover:bg-zinc-800 ${theme === "mine" ? "text-amber-400" : "text-zinc-300"}`}>My own colours…</summary>
                  <form action={setMyThemeAction} className="mt-2 space-y-1 px-1">
                    {COLOR_KEYS.map((k) => (
                      <label key={k} className="flex items-center justify-between gap-2 text-xs text-zinc-400">{COLOR_LABELS[k]}
                        <input type="color" name={k} defaultValue={editColors[k]} className="h-6 w-10 cursor-pointer rounded border border-zinc-700 bg-transparent" /></label>))}
                    <button className="btn-ghost w-full border border-zinc-700">Use my colours</button>
                    <p className="text-[11px] text-zinc-500">Only you see this, colours only. Unreadable text is fixed for you.</p>
                  </form>
                  <div className="mt-2 space-y-1 px-1">
                    <label className="block text-[11px] text-zinc-500" htmlFor="ts-code-out">Share these colours: copy this code</label>
                    <input id="ts-code-out" readOnly value={mineCode(editColors)} className="input !py-1 font-mono text-[11px]" />
                  </div>
                  <form action={setMyThemeAction} className="mt-2 space-y-1 px-1">
                    <label className="block text-[11px] text-zinc-500" htmlFor="ts-code-in">Got a code from a friend? Paste it here</label>
                    <input id="ts-code-in" name="code" required placeholder="ts1-0b1020-131a33-…" pattern="\s*([tT][sS]1-)?([0-9a-fA-F]{6}-){5}[0-9a-fA-F]{6}\s*" className="input !py-1 font-mono text-[11px]" />
                    <button className="btn-ghost w-full border border-zinc-700">Use this code</button>
                  </form>
                </details>
              </div>
            </details>
            {auth ? (
              <>
                {isAdmin && <Link href="/admin">Admin</Link>}
                <Link href="/account">{auth.user.minecraftUsername}</Link>
                <form action={logoutAction}><input type="hidden" name="_csrf" value={csrf} /><button className="btn-ghost">Sign out</button></form>
              </>
            ) : (
              <><Link href="/login">Sign in</Link><Link href="/register" className="btn">Register</Link></>
            )}
          </nav>
        </header>
        {maintenance && isAdmin && (
          <div className="border-b border-red-700 bg-red-950 px-4 py-2 text-center text-sm text-red-200">
            Maintenance mode is ON: visitors only see your message. <Link href="/admin/site/general" className="underline">Turn it off</Link>
          </div>)}
        {required && !lic.licensed && isAdmin && (
          <div className="border-b border-red-700 bg-red-950 px-4 py-2 text-center text-sm text-red-200">
            This site is not licensed: {reasonText(lic.reason)} <Link href="/admin/license" className="underline">Open Admin &gt; License</Link>
          </div>)}
        {!blocked && !inMaintenance && boost && <div className="bg-amber-500/15 px-4 py-2 text-center text-sm text-amber-300">{boost.label}: x{boost.multiplier} {brand.currencyMany} from playtime until {boost.endsAt.toISOString().slice(0, 16).replace("T", " ")} UTC</div>}
        {!blocked && !inMaintenance && <Announcements />}
        <main className="mx-auto max-w-4xl px-4 py-8">{inMaintenance ? (
          <div className="card space-y-2 text-center">
            <h1 className="text-xl font-bold">Back soon</h1>
            <p className="text-sm text-zinc-300"><Rich text={site?.general.maintenanceMessage || MAINTENANCE_FALLBACK} /></p>
            <p className="text-xs text-zinc-500"><Link href="/login" className="underline">Admin sign in</Link></p>
          </div>) : blocked ? (
          <div className="card space-y-2 text-center">
            <h1 className="text-xl font-bold">This site is not available right now</h1>
            <p className="text-sm text-zinc-400">The website&apos;s license is not active.{isAdmin ? <> <Link href="/admin/license" className="underline">Open Admin &gt; License</Link> to fix it.</> : " The owner needs to fix this; please try again later."}</p>
          </div>) : children}</main>
        {(brand.footer || brand.poweredBy) && (
          <footer className="mx-auto max-w-4xl px-4 pb-10 text-center text-xs text-zinc-500">
            {brand.footer && <p>{brand.footer}</p>}
            {brand.poweredBy && <p>Powered by NovaVault</p>}
          </footer>)}
      </body>
    </html>
  );
}
