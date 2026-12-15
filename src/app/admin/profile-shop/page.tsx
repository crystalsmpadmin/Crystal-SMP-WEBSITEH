import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { ITEM_KINDS, KIND_LABEL, STYLES, listAllItems } from "../../../services/profile-shop.ts";
import { deleteProfileItemAction, saveProfileItemAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";
import { ShopBadge } from "../../ProfileFx.tsx";

export const dynamic = "force-dynamic";

export default async function AdminProfileShop({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const sp = await searchParams;
  const csrf = await csrfToken();
  const items = await listAllItems(getPrisma());
  const hidden = <input type="hidden" name="_csrf" value={csrf} />;
  const all = [...new Set(Object.values(STYLES).flat())];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="profileshop" />
      <Notice ok={sp.ok} error={sp.e} />
      <section className="card space-y-3">
        <h2 className="font-semibold">Profile shop</h2>
        <p className="text-sm text-zinc-400">What players can buy with tokens on <a href="/profile-shop" className="underline">/profile-shop</a>: <b>badges</b> and effects for the <b>name</b>, the <b>banner</b> and the <b>avatar frame</b>. They are only for show. Change a price, switch an item off (players who already own it keep it), or add your own badges. Effects use the looks the site already knows: {all.join(", ")}.</p>
        {ITEM_KINDS.map((k) => (
          <details key={k} className="rounded border border-zinc-800 p-3" open={k === "BADGE"}>
            <summary className="cursor-pointer text-sm font-semibold">{KIND_LABEL[k]} <span className="font-normal text-zinc-500">({items.filter((i) => i.kind === k).length})</span></summary>
            <div className="mt-3 space-y-3">
              {items.filter((i) => i.kind === k).map((i) => (
                <div key={i.slug} className="rounded border border-zinc-800 p-3">
                  <form action={saveProfileItemAction} className="grid gap-2 sm:grid-cols-6">{hidden}<input type="hidden" name="slug" value={i.slug} /><input type="hidden" name="kind" value={i.kind} />
                    <div className="sm:col-span-2"><label className="label" htmlFor={`n-${i.slug}`}>Name</label><input id={`n-${i.slug}`} name="name" defaultValue={i.name} className="input" maxLength={48} required /></div>
                    <div><label className="label" htmlFor={`p-${i.slug}`}>Price</label><input id={`p-${i.slug}`} name="price" type="number" min="0" max="1000000" defaultValue={i.price} className="input" /></div>
                    <div><label className="label" htmlFor={`o-${i.slug}`}>Order</label><input id={`o-${i.slug}`} name="sortOrder" type="number" defaultValue={i.sortOrder} className="input" /></div>
                    {i.kind === "BADGE" ? (<>
                      <div><label className="label" htmlFor={`i-${i.slug}`}>Symbol</label><input id={`i-${i.slug}`} name="icon" defaultValue={i.icon ?? ""} className="input" maxLength={8} /></div>
                      <div><label className="label" htmlFor={`c-${i.slug}`}>Colour</label><input id={`c-${i.slug}`} name="color" defaultValue={i.color ?? "#a1a1aa"} className="input font-mono" maxLength={7} /></div>
                    </>) : (
                      <div className="sm:col-span-2"><label className="label" htmlFor={`s-${i.slug}`}>Look</label>
                        <select id={`s-${i.slug}`} name="style" defaultValue={i.style ?? ""} className="input">{STYLES[i.kind as Exclude<typeof i.kind, "BADGE">].map((s) => <option key={s} value={s}>{s}</option>)}</select></div>)}
                    <div className="sm:col-span-4"><label className="label" htmlFor={`d-${i.slug}`}>Description</label><input id={`d-${i.slug}`} name="description" defaultValue={i.description} className="input" maxLength={160} /></div>
                    <label className="flex items-center gap-2 text-sm sm:col-span-1"><input type="checkbox" name="enabled" defaultChecked={i.enabled} /> For sale</label>
                    <div className="flex items-center gap-2 sm:col-span-1"><button className="btn">Save</button>{i.kind === "BADGE" && <ShopBadge item={i} />}</div>
                    <p className="text-xs text-zinc-500 sm:col-span-6">{i.owners} owner(s) · id {i.slug}</p>
                  </form>
                  <form action={deleteProfileItemAction} className="mt-1">{hidden}<input type="hidden" name="slug" value={i.slug} /><button className="btn-ghost text-xs text-red-400">Delete (only if nobody owns it)</button></form>
                </div>))}
            </div>
          </details>))}
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Add an item</h2>
        <form action={saveProfileItemAction} className="grid gap-3 sm:grid-cols-3">{hidden}
          <div><label className="label" htmlFor="ni-slug">Id (small letters, digits, -)</label><input id="ni-slug" name="slug" className="input font-mono" required maxLength={40} pattern="[a-z0-9][a-z0-9\-]{0,39}" placeholder="badge-moon" /></div>
          <div><label className="label" htmlFor="ni-kind">Kind</label><select id="ni-kind" name="kind" className="input">{ITEM_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></div>
          <div><label className="label" htmlFor="ni-name">Name</label><input id="ni-name" name="name" className="input" required maxLength={48} /></div>
          <div className="sm:col-span-3"><label className="label" htmlFor="ni-desc">Description</label><input id="ni-desc" name="description" className="input" maxLength={160} /></div>
          <div><label className="label" htmlFor="ni-price">Price (tokens)</label><input id="ni-price" name="price" type="number" min="0" defaultValue={50} className="input" /></div>
          <div><label className="label" htmlFor="ni-order">Order</label><input id="ni-order" name="sortOrder" type="number" defaultValue={500} className="input" /></div>
          <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="enabled" defaultChecked /> For sale</label>
          <div><label className="label" htmlFor="ni-icon">Badge symbol (emoji)</label><input id="ni-icon" name="icon" className="input" maxLength={8} placeholder="🌙" /></div>
          <div><label className="label" htmlFor="ni-color">Badge colour</label><input id="ni-color" name="color" className="input font-mono" maxLength={7} defaultValue="#a1a1aa" /></div>
          <div><label className="label" htmlFor="ni-style">Look (effects only)</label><select id="ni-style" name="style" className="input"><option value="">(badge)</option>{all.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
          <div className="sm:col-span-3"><button className="btn">Add item</button></div>
        </form>
      </section>
    </div>
  );
}
