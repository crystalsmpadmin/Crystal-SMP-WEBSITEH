import { Rich } from "../Rich.tsx";
import { FxName } from "../ProfileFx.tsx";
import Link from "next/link";
import { getPrisma } from "../../lib/db.ts";
import { listProfiles } from "../../services/profiles.ts";
import { ProfileAvatar } from "../ProfileAvatar.tsx";
import { getSiteTexts } from "../../services/site-config.ts";
import { Intro } from "../Intro.tsx";

export const metadata = { title: "Profiles" };

export default async function Profiles({ searchParams }: { searchParams: Promise<{ q?: string; p?: string }> }) {
  const sp = await searchParams;
  const texts = await getSiteTexts(getPrisma());
  const q = (sp.q ?? "").slice(0, 16);
  const res = await listProfiles(getPrisma(), { q, page: Number(sp.p) || 1 }).catch(() => null);
  const href = (p: number) => `/profiles?${new URLSearchParams({ ...(q ? { q } : {}), p: String(p) })}`;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{texts.profilesTitle}</h1>
      <Intro text={texts.profilesIntro} />
      <form className="flex gap-2" action="/profiles">
        <input name="q" defaultValue={q} className="input" placeholder="Find a player by name" maxLength={16} aria-label="Find a player by name" />
        <button className="btn">Search</button>
      </form>
      {!res ? <p className="text-sm text-zinc-400">The list could not be loaded right now.</p>
        : res.rows.length === 0 ? <p className="text-sm text-zinc-400">{q ? "Nobody with that name." : "No profiles yet. Players appear here once they link their Minecraft account."}</p>
        : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {res.rows.map((r) => (
              <li key={r.userId}>
                <Link href={`/u/${encodeURIComponent(r.username)}`} className="card flex items-center gap-3 hover:border-amber-400">
                  <ProfileAvatar userId={r.userId} hasAvatar={r.hasAvatar} version={r.version} skin={r.skinV ? { id: r.accountId, v: r.skinV } : null} name={r.username} size={56} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-semibold"><span className="truncate"><FxName text={r.username} effect={r.nameStyle} /></span>{r.badges.length > 0 ? r.badges.map((x) => <span key={x.name} className="rounded-full border border-zinc-600 px-2 py-0.5 text-xs"><Rich text={x.display} /></span>) : r.staff && <span className="rounded-full bg-amber-900/60 px-2 py-0.5 text-xs text-amber-200">Staff</span>}</span>
                    {r.bio && <span className="block truncate text-sm text-zinc-400">{r.bio}</span>}
                  </span>
                </Link>
              </li>))}
          </ul>)}
      {res && res.pages > 1 && (
        <p className="flex items-center justify-center gap-4 text-sm">
          {res.page > 1 ? <Link href={href(res.page - 1)}>← Newer</Link> : <span className="text-zinc-600">← Newer</span>}
          <span className="text-zinc-400">Page {res.page} of {res.pages}</span>
          {res.page < res.pages ? <Link href={href(res.page + 1)}>Older →</Link> : <span className="text-zinc-600">Older →</span>}
        </p>)}
    </div>
  );
}
