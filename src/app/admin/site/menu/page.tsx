import { getPrisma } from "../../../../lib/db.ts";
import { AdminNav } from "../../AdminNav.tsx";
import { Notice } from "../../../Notice.tsx";
import { SiteNav } from "../SiteNav.tsx";
import { adminOnly } from "../guard.ts";
import { MENU_DEFAULTS, getSiteConfig, listSitePages } from "../../../../services/site-config.ts";
import { saveSiteMenuAction } from "../../../actions.ts";

export default async function SiteMenu({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { csrf } = await adminOnly();
  const { e, ok } = await searchParams;
  const db = getPrisma();
  const [c, pages] = await Promise.all([getSiteConfig(db), listSitePages(db)]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="site" />
      <SiteNav current="menu" />
      <Notice error={e} ok={ok} />
      <form action={saveSiteMenuAction} className="card space-y-4">
        <input type="hidden" name="_csrf" value={csrf} />
        <p className="text-sm text-zinc-400">Change what each entry of the top menu says, put them in the order you like (smallest number first), or hide them. Hiding only removes the button: the page itself still works for anyone who knows the address. Hiding &quot;Profiles&quot; also hides &quot;Profile shop&quot;.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-zinc-400"><tr><th className="py-1 pr-3">Page</th><th className="pr-3">Menu word</th><th className="pr-3">Position</th><th>Hide</th></tr></thead>
            <tbody>{c.menu.order.map((k, i) => (
              <tr key={k} className="border-t border-zinc-800">
                <td className="py-2 pr-3 text-zinc-300">{MENU_DEFAULTS[k].label} <span className="text-xs text-zinc-500">{MENU_DEFAULTS[k].href}</span></td>
                <td className="pr-3"><input name={`label_${k}`} defaultValue={c.menu.labels[k] ?? ""} placeholder={MENU_DEFAULTS[k].label} maxLength={24} aria-label={`Menu word for ${MENU_DEFAULTS[k].label}`} className="input !py-1" /></td>
                <td className="pr-3"><input name={`pos_${k}`} type="number" min={1} max={99} defaultValue={i + 1} aria-label={`Position of ${MENU_DEFAULTS[k].label}`} className="input !py-1 w-20" /></td>
                <td><input type="checkbox" name="hidden" value={k} defaultChecked={c.hiddenNav.includes(k)} aria-label={`Hide ${MENU_DEFAULTS[k].label}`} /></td>
              </tr>))}</tbody>
          </table>
        </div>
        <button className="btn">Save menu</button>
      </form>
      <section className="card space-y-1 text-sm text-zinc-400">
        <h2 className="font-semibold text-zinc-200">After these entries</h2>
        <p>Your own pages marked &quot;in menu&quot; ({pages.filter((p) => p.inMenu && p.published).map((p) => p.title).join(", ") || "none yet"}) come next, then Discord (if set) and your extra links from <a href="/admin/branding" className="underline">Branding</a>. Pages are edited under <a href="/admin/site/pages" className="underline">Your pages</a>.</p>
      </section>
    </div>
  );
}
