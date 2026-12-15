"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Rich } from "../Rich.tsx";
import { parseMiniMessage } from "../../lib/minimessage.ts";

export interface ShopProduct {
  id: string; name: string; description: string; lore: string[]; price: number; currency: string; imageUrl: string | null;
  rankName: string | null; eventName: string | null; eventEnds: string | null; stockRemaining: number | null;
  /** What the player has in this item's currency (null = not signed in / not linked). */
  have: number | null; idem: string;
}
export interface ShopCategory { id: string; name: string; products: ShopProduct[] }
type Sort = "default" | "price-asc" | "price-desc" | "name";

const plain = (t: string) => parseMiniMessage(t).map((s) => s.text).join("");
const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private window: preferences just are not remembered */ } },
};
const prefersReduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const canHover = () => typeof matchMedia !== "function" || matchMedia("(hover: hover)").matches;

function BuyButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button className="btn buy-btn" disabled={disabled || pending}>{pending ? <><span className="spin" aria-hidden /> Buying…</> : "Buy"}</button>;
}

function Progress({ have, price, currency, show }: { have: number | null; price: number; currency: string; show: boolean }) {
  if (have === null || have >= price) return null;
  const pct = Math.max(2, Math.min(100, Math.round((have / price) * 100)));
  return (
    <div className="mt-2" title={`You have ${have} of ${price} ${currency}`}>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800"><div className="progress-fill h-full rounded-full" style={{ width: show ? `${pct}%` : "0%" }} /></div>
      <p className="mt-1 text-[11px] text-zinc-500">{have} / {price} {currency} · {price - have} to go</p>
    </div>
  );
}

function Details({ p }: { p: ShopProduct }) {
  return (
    <>
      <p className="text-sm text-zinc-400"><Rich text={p.description} /></p>
      {p.lore.length > 0 && <p className="mt-1 text-xs text-zinc-500"><Rich text={p.lore.join("\n")} /></p>}
      {p.rankName && <p className="mt-1 text-xs text-amber-400">Gives you the <b>{p.rankName}</b> rank</p>}
      {p.eventName && <p className="mt-1 text-xs text-orange-400">{p.eventName} item. On sale until {p.eventEnds} UTC</p>}
      {p.stockRemaining !== null && <p className={`mt-1 text-xs ${p.stockRemaining <= 5 ? "text-red-400" : "text-zinc-500"}`}>{p.stockRemaining <= 5 ? `Only ${p.stockRemaining} left!` : `${p.stockRemaining} left`}</p>}
    </>
  );
}

export function ShopBrowser({ categories, canBuy, csrf, buy }: { categories: ShopCategory[]; canBuy: boolean; csrf: string; buy: (form: FormData) => void | Promise<void> }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("default");
  const [affordable, setAffordable] = useState(false);
  const [onlyFav, setOnlyFav] = useState(false);
  const [cat, setCat] = useState("all");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [motion, setMotion] = useState(true);
  const [favs, setFavs] = useState<Set<string>>(new Set());
  const [quick, setQuick] = useState<ShopProduct | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Remembered per browser: view, animations, favourites. Read after the first paint so the server and browser HTML match.
  useEffect(() => {
    if (store.get("ts.shop.view") === "list") setView("list");
    if (store.get("ts.shop.motion") === "off") setMotion(false);
    try { const f = JSON.parse(store.get("ts.shop.favs") ?? "[]"); if (Array.isArray(f)) setFavs(new Set(f.filter((x) => typeof x === "string"))); } catch { /* ignore */ }
    const t = setTimeout(() => setReady(true), 60);   // lets the "how close am I" bars grow from empty
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key === "/" && el && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !el.isContentEditable) { e.preventDefault(); search.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    // Very old browsers have no <dialog> pop-up support; there the item simply shows in place instead of crashing.
    if (quick && !d.open) { if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", ""); }
    if (!quick && d.open) { if (typeof d.close === "function") d.close(); else d.removeAttribute("open"); }
  }, [quick]);

  const say = (t: string) => { setToast(t); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 1800); };
  const toggleFav = (p: ShopProduct) => {
    const next = new Set(favs);
    if (next.has(p.id)) { next.delete(p.id); say("Removed from favourites"); } else { next.add(p.id); say(`Saved “${plain(p.name)}” to favourites`); }
    setFavs(next); store.set("ts.shop.favs", JSON.stringify([...next]));
  };

  const total = categories.reduce((n, c) => n + c.products.length, 0);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cmp: Record<Sort, ((a: ShopProduct, b: ShopProduct) => number) | null> = {
      default: null, "price-asc": (a, b) => a.price - b.price, "price-desc": (a, b) => b.price - a.price, name: (a, b) => plain(a.name).localeCompare(plain(b.name)),
    };
    return categories
      .filter((c) => cat === "all" || c.id === cat)
      .map((c) => {
        let list = c.products.filter((p) =>
          (!q || `${plain(p.name)} ${plain(p.description)} ${p.rankName ?? ""}`.toLowerCase().includes(q)) &&
          (!affordable || (p.have !== null && p.have >= p.price)) && (!onlyFav || favs.has(p.id)));
        const f = cmp[sort];
        if (f) list = [...list].sort(f);
        return { ...c, products: list };
      })
      .filter((c) => c.products.length > 0);
  }, [categories, query, sort, affordable, onlyFav, cat, favs]);
  const count = shown.reduce((n, c) => n + c.products.length, 0);
  const filtering = query !== "" || affordable || onlyFav || cat !== "all" || sort !== "default";
  const reset = () => { setQuery(""); setAffordable(false); setOnlyFav(false); setCat("all"); setSort("default"); };

  // 3D tilt with a moving shine under the mouse (not on touch screens, and never with reduced motion).
  const tilt = (e: React.PointerEvent<HTMLElement>) => {
    if (!motion || e.pointerType !== "mouse" || prefersReduced() || !canHover()) return;
    const el = e.currentTarget, r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--ry", `${((x - 0.5) * 9).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${((0.5 - y) * 9).toFixed(2)}deg`);
    el.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
  };
  const untilt = (e: React.PointerEvent<HTMLElement>) => { const s = e.currentTarget.style; s.removeProperty("--rx"); s.removeProperty("--ry"); };

  const buyForm = (p: ShopProduct) => canBuy && (
    <form action={buy}>
      <input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="productId" value={p.id} /><input type="hidden" name="idempotencyKey" value={p.idem} />
      <BuyButton disabled={p.have === null || p.have < p.price} />
    </form>
  );

  let index = 0;
  return (
    <div data-motion={motion ? "on" : "off"} className="space-y-4">
      <div className="shop-toolbar card !p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[10rem] flex-1">
            <input ref={search} className="input !pr-8" type="search" placeholder="Search the shop…  ( / )" aria-label="Search the shop" value={query}
              onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setQuery(""); e.currentTarget.blur(); } }} />
          </div>
          <select className="input !w-auto" aria-label="Sort items" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="default">Sort: shop order</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="name">Name: A to Z</option>
          </select>
          <button type="button" className={`chip ${view === "grid" ? "chip-on" : ""}`} aria-pressed={view === "grid"} onClick={() => { setView("grid"); store.set("ts.shop.view", "grid"); }} title="Grid view">▦</button>
          <button type="button" className={`chip ${view === "list" ? "chip-on" : ""}`} aria-pressed={view === "list"} onClick={() => { setView("list"); store.set("ts.shop.view", "list"); }} title="List view">☰</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={`chip ${cat === "all" ? "chip-on" : ""}`} onClick={() => setCat("all")}>All</button>
          {categories.map((c) => <button key={c.id} type="button" className={`chip ${cat === c.id ? "chip-on" : ""}`} onClick={() => setCat(c.id)}>{plain(c.name)}</button>)}
          <span className="mx-1 hidden h-5 w-px bg-zinc-700 sm:block" />
          <button type="button" className={`chip ${onlyFav ? "chip-on" : ""}`} aria-pressed={onlyFav} onClick={() => setOnlyFav(!onlyFav)}>♥ Favourites{favs.size ? ` (${favs.size})` : ""}</button>
          {canBuy && <button type="button" className={`chip ${affordable ? "chip-on" : ""}`} aria-pressed={affordable} onClick={() => setAffordable(!affordable)}>I can afford</button>}
          <button type="button" className={`chip ${motion ? "chip-on" : ""}`} aria-pressed={motion} onClick={() => { setMotion(!motion); store.set("ts.shop.motion", motion ? "off" : "on"); }} title="Turn animations on or off">✨ Animations</button>
        </div>
        <p className="text-xs text-zinc-500" aria-live="polite">Showing {count} of {total} item{total === 1 ? "" : "s"}{filtering && <> · <button type="button" className="underline" onClick={reset}>clear filters</button></>}</p>
      </div>

      {count === 0 && <div className="card text-center text-zinc-400 pop-in"><p className="text-lg">Nothing matches.</p><p className="text-sm">{onlyFav && favs.size === 0 ? "Tap the ♥ on an item to save it here." : "Try a different search."}</p><button type="button" className="btn-ghost mt-3" onClick={reset}>Clear filters</button></div>}

      {shown.map((c) => (
        <section key={c.id} className="space-y-3">
          <h2 className="font-semibold text-zinc-300"><Rich text={c.name} /></h2>
          <div className={view === "grid" ? "grid gap-3 sm:grid-cols-2" : "grid gap-2"}>
            {c.products.map((p) => {
              const i = index++;
              const fav = favs.has(p.id);
              return (
                <div key={p.id} className={`card tilt pop-in flex gap-3 ${view === "list" ? "flex-row items-center" : "flex-col justify-between"}`} style={{ "--d": `${Math.min(i * 45, 540)}ms` } as React.CSSProperties}
                  onPointerMove={tilt} onPointerLeave={untilt}>
                  <button type="button" className={`fav ${fav ? "fav-on" : ""}`} aria-pressed={fav} aria-label={fav ? `Remove ${plain(p.name)} from favourites` : `Save ${plain(p.name)} to favourites`} onClick={() => toggleFav(p)}>
                    <span key={String(fav)} className="fav-heart">{fav ? "♥" : "♡"}</span>
                  </button>
                  <div className={view === "list" ? "flex min-w-0 flex-1 items-center gap-3" : ""}>
                    {p.imageUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className={`img-zoom rounded-lg object-cover ${view === "list" ? "h-16 w-16 shrink-0" : "mb-3 h-36 w-full"}`} />}
                    <div className="min-w-0">
                      <h3 className="font-semibold"><Rich text={p.name} /></h3>
                      <Details p={p} />
                      {view === "grid" && <Progress have={p.have} price={p.price} currency={p.currency} show={ready && motion} />}
                    </div>
                  </div>
                  <div className={`flex items-center gap-2 ${view === "list" ? "shrink-0 flex-col items-end" : "justify-between"}`}>
                    <span className="price font-bold text-amber-400">{p.price} {p.currency}</span>
                    <div className="flex items-center gap-2">
                      <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setQuick(p)}>Quick view</button>
                      {buyForm(p)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <dialog ref={dialog} className="quick" onClose={() => setQuick(null)} onClick={(e) => { if (e.target === dialog.current) setQuick(null); }} aria-label="Item details">
        {quick && (
          <div className="space-y-3 p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-xl font-bold"><Rich text={quick.name} /></h3>
              <button type="button" className="btn-ghost !px-2.5 !py-1" aria-label="Close" onClick={() => setQuick(null)}>✕</button>
            </div>
            {quick.imageUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={quick.imageUrl} alt="" referrerPolicy="no-referrer" className="max-h-64 w-full rounded-lg object-cover" />}
            <Details p={quick} />
            <Progress have={quick.have} price={quick.price} currency={quick.currency} show />
            <div className="flex items-center justify-between pt-1">
              <span className="text-lg font-bold text-amber-400">{quick.price} {quick.currency}</span>
              {buyForm(quick)}
            </div>
          </div>
        )}
      </dialog>

      <div className={`toast ${toast ? "toast-on" : ""}`} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
