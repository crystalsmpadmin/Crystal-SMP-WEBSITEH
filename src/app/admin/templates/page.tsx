import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { ALL_THEMES } from "../../../services/appearance.ts";
import { listCustomThemes } from "../../../services/themes.ts";
import { TEMPLATES, allTemplates, getTemplate, type SiteTemplate } from "../../../services/templates.ts";
import { buildPack, packToText, slugify } from "../../../services/template-pack.ts";
import { applyTemplateAction, deleteTemplateAction, installPackAction, saveTemplateAction } from "../../actions.ts";
import { CopyButton } from "../../CopyButton.tsx";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

function TemplateForm({ t, themes, csrf, isNew }: { t: SiteTemplate; themes: { id: string; label: string }[]; csrf: string; isNew: boolean }) {
  const f = "input";
  return (
    <form action={saveTemplateAction} className="space-y-3">
      <input type="hidden" name="_csrf" value={csrf} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Template id</label><input name="slug" defaultValue={isNew ? "" : t.id.replace(/^t-/, "")} className={f} minLength={2} maxLength={22} pattern="[a-zA-Z0-9\-]+" readOnly={!isNew} placeholder="my-server" required={isNew} /></div>
        <div><label className="label">Template name</label><input name="label" defaultValue={t.label} className={f} required maxLength={40} /></div>
        <div><label className="label">Starting theme</label>
          <select name="theme" defaultValue={t.theme} className={f}>{themes.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
        <div className="sm:col-span-3"><label className="label">Short description (shown in the list)</label><input name="about" defaultValue={t.about} className={f} required maxLength={120} /></div>
        <div><label className="label">Site name</label><input name="siteName" defaultValue={t.siteName} className={f} required maxLength={40} /></div>
        <div><label className="label">Small line above the title</label><input name="eyebrow" defaultValue={t.eyebrow} className={f} required maxLength={40} /></div>
        <div><label className="label">Coin letter</label><input name="coin" defaultValue={t.coin} className={f} required maxLength={3} /></div>
        {[0, 1, 2].map((i) => <div key={i}><label className="label">Headline word {i + 1}</label><input name={`w${i + 1}`} defaultValue={t.words[i]} className={f} required maxLength={16} /></div>)}
        <div className="sm:col-span-3"><label className="label">Tagline (use {"{every}"} for the earning time)</label><textarea name="tagline" defaultValue={t.tagline} className={f} rows={2} required maxLength={300} /></div>
        <div><label className="label">Main button</label><input name="primary" defaultValue={t.primary} className={f} required maxLength={30} /></div>
        <div><label className="label">Second button</label><input name="secondary" defaultValue={t.secondary} className={f} required maxLength={30} /></div>
        <span />
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-1 sm:col-span-3 sm:grid sm:grid-cols-[12rem_1fr] sm:gap-3 sm:space-y-0">
            <div><label className="label">Step {i + 1} title</label><input name={`s${i + 1}t`} defaultValue={t.steps[i]![0]} className={f} required maxLength={30} /></div>
            <div><label className="label">Step {i + 1} text</label><input name={`s${i + 1}x`} defaultValue={t.steps[i]![1]} className={f} required maxLength={220} /></div>
          </div>))}
      </div>
      <button className="btn">{isNew ? "Make template" : "Save template"}</button>
    </form>
  );
}

export default async function AdminTemplates({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { e, ok } = await searchParams;
  const db = getPrisma();
  const [all, active, customThemes] = await Promise.all([allTemplates(db), getTemplate(db), listCustomThemes(db)]);
  const csrf = await csrfToken();
  const themes = [...ALL_THEMES.map((id) => ({ id, label: id })), ...customThemes.map((c) => ({ id: c.id, label: `${c.name} (yours)` }))];
  const builtinIds = new Set(TEMPLATES.map((t) => t.id));
  const packs = new Map<string, string>();
  for (const t of all) packs.set(t.id, packToText(await buildPack(db, t.id)));
  const blank: SiteTemplate = { ...active, id: "", label: "", about: "" };
  const dl = (id: string, name: string) => `data:application/json;charset=utf-8,${encodeURIComponent(packs.get(id)!)}#${slugify(name)}`;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="templates" />
      <Notice error={e} ok={ok} />

      <section className="card space-y-3">
        <h2 className="font-semibold">Import a template pack</h2>
        <p className="text-sm text-zinc-400">A pack is one small file (<code>.tokenstore-template.json</code>) with the home page wording and, if the maker added one, a theme. Packs are plain data only: no scripts, links or pictures, so installing one cannot do anything except change how your site reads and looks. Nothing you already have is replaced.</p>
        <form action={installPackAction} encType="multipart/form-data" className="space-y-3">
          <input type="hidden" name="_csrf" value={csrf} />
          <div><label className="label" htmlFor="packFile">Pack file</label><input id="packFile" name="file" type="file" accept=".json,application/json" className="input" /></div>
          <div><label className="label" htmlFor="packText">…or paste the pack text</label><textarea id="packText" name="pack" rows={4} className="input font-mono text-xs" placeholder='{"format":"tokenstore-template", ...}' /></div>
          <button className="btn">Install pack</button>
        </form>
      </section>

      <form action={applyTemplateAction} className="card space-y-3">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="back" value="/admin/templates" />
        <h2 className="font-semibold">Switch template ({all.length})</h2>
        <p className="text-sm text-zinc-400">Now using: <b>{active.label}</b>.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {all.map((t) => (
            <label key={t.id} className="flex cursor-pointer gap-2 rounded-lg border border-zinc-700 p-3 text-sm has-[:checked]:border-amber-400">
              <input type="radio" name="template" value={t.id} defaultChecked={t.id === active.id} className="mt-1" />
              <span><b>{t.label}</b>{!builtinIds.has(t.id) && <span className="ml-2 rounded bg-zinc-800 px-1.5 text-[11px] text-zinc-300">yours</span>}<br /><span className="text-zinc-400">{t.about}</span></span>
            </label>))}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="branding" value="1" /> Also set the site name and the starting theme that go with it</label>
        <button className="btn">Use this template</button>
      </form>

      <section className="card space-y-3">
        <h2 className="font-semibold">Make a template</h2>
        <p className="text-sm text-zinc-400">Starts from the template you use now. Pick a theme from the built-in ones or your own (Admin &gt; Themes).</p>
        <TemplateForm t={blank} themes={themes} csrf={csrf} isNew />
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Share or edit ({all.length})</h2>
        <p className="text-xs text-zinc-500">Download a pack to give to someone else, or copy its text. Built-in animated themes are shared as their colours only (the moving effect is not part of a pack); themes you made yourself keep their animation.</p>
        {all.map((t) => (
          <details key={t.id} className="rounded-lg border border-zinc-800 p-3">
            <summary className="flex cursor-pointer flex-wrap items-center gap-3"><b>{t.label}</b><span className="font-mono text-xs text-zinc-500">{t.id}</span>{t.id === active.id && <span className="text-xs text-amber-400">in use</span>}</summary>
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <a className="btn" href={dl(t.id, t.label).split("#")[0]} download={`${slugify(t.label)}.tokenstore-template.json`}>Download pack</a>
                <CopyButton text={packs.get(t.id)!} />
              </div>
              <textarea readOnly rows={5} className="input font-mono text-xs" defaultValue={packs.get(t.id)} aria-label={`Pack text for ${t.label}`} />
              {!builtinIds.has(t.id) && (
                <>
                  <TemplateForm t={t} themes={themes} csrf={csrf} isNew={false} />
                  <form action={deleteTemplateAction}><input type="hidden" name="_csrf" value={csrf} /><input type="hidden" name="id" value={t.id} /><button className="btn-ghost text-red-400">Delete template</button></form>
                </>)}
            </div>
          </details>))}
      </section>
    </div>
  );
}
