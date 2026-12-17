import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Db, DbOrTx } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { getSetting, setSetting } from "./settings.ts";

/** The developer docs: plain Markdown files in content/dev-docs. Only slugs listed here can ever be read (no file paths from the address). */
export const DEV_DOCS = [
  { slug: "overview", title: "Overview", file: "overview.md" },
  { slug: "deploy", title: "Deploy the website", file: "deploy.md" },
  { slug: "branding", title: "Branding and handing it to others", file: "branding.md" },
  { slug: "templates", title: "Template packs and themes", file: "templates.md" },
  { slug: "ranks", title: "Rank automation", file: "ranks.md" },
  { slug: "plugin", title: "Paper plugin: build, install, configure", file: "plugin.md" },
  { slug: "commands", title: "Commands, permissions, custom commands", file: "commands.md" },
  { slug: "codes", title: "Redeem codes", file: "codes.md" },
  { slug: "skins", title: "Skins and profile pictures", file: "skins.md" },
  { slug: "license", title: "License key", file: "license.md" },
  { slug: "platforms", title: "Other platforms (Velocity, Bungee, Fabric, Forge...)", file: "platforms.md" },
  { slug: "api", title: "Plugin API: signing and rules", file: "api.md" },
  { slug: "credits", title: "Credits", file: "credits.md" },
  { slug: "api-reference", title: "Plugin API reference (generated)", file: null },
] as const;

export type DevDoc = (typeof DEV_DOCS)[number];
export const findDoc = (slug: string | undefined): DevDoc | undefined => DEV_DOCS.find((d) => d.slug === (slug ?? "overview"));

export async function readDoc(d: DevDoc): Promise<string | null> {
  if (!d.file) return null;
  try { return await readFile(path.join(process.cwd(), "content", "dev-docs", d.file), "utf8"); } catch { return null; }
}

/** Which docs ordinary visitors may read. Admins always see all of them. Until an admin chooses, only the Credits page is public. */
const PUBLIC_KEY = "docs.public";
export const DEFAULT_PUBLIC_DOCS: string[] = ["credits"];
const known = (x: unknown): x is string => typeof x === "string" && DEV_DOCS.some((d) => d.slug === x);

export async function getPublicDocs(db: DbOrTx): Promise<string[]> {
  try {
    const raw = await getSetting(db, PUBLIC_KEY);
    if (raw === null) return [...DEFAULT_PUBLIC_DOCS];
    const j = JSON.parse(raw);
    return Array.isArray(j) ? DEV_DOCS.map((d) => d.slug as string).filter((s) => (j as unknown[]).includes(s)) : [...DEFAULT_PUBLIC_DOCS];
  } catch { return [...DEFAULT_PUBLIC_DOCS]; }
}

export async function setPublicDocs(db: Db, slugs: string[], actor: { actorUserId?: string | null; actorLabel?: string | null }): Promise<string[]> {
  const next = DEV_DOCS.map((d) => d.slug as string).filter((s) => slugs.filter(known).includes(s));
  await db.$transaction(async (tx) => {
    await setSetting(tx, PUBLIC_KEY, JSON.stringify(next));
    await writeAudit(tx, { ...actor, action: "docs.public", details: { public: next } });
  });
  return next;
}

// ---------------------------------------------------------------------------------------------------------------- pages written by admins
export const CUSTOM_DOC_BODY_MAX = 40_000;
const CUSTOM_SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
type Actor = { actorUserId?: string | null; actorLabel?: string | null };
export interface CustomDocView { slug: string; title: string; body: string; isPublic: boolean; updatedAt: Date }

export async function listCustomDocs(db: DbOrTx): Promise<CustomDocView[]> {
  const rows = await db.customDoc.findMany({ orderBy: [{ title: "asc" }] });
  return rows.map((r) => ({ slug: r.slug, title: r.title, body: r.body, isPublic: r.isPublic, updatedAt: r.updatedAt }));
}

export async function saveCustomDoc(db: Db, p: { slug: string; title: string; body: string; isPublic: boolean }, actor: Actor): Promise<CustomDocView> {
  const slug = p.slug.trim().toLowerCase();
  if (!CUSTOM_SLUG.test(slug)) throw new AppError("VALIDATION", "The page address can be 1 to 40 small letters, digits or -, for example setup-notes");
  if (DEV_DOCS.some((d) => d.slug === slug)) throw new AppError("VALIDATION", `"${slug}" is already one of the built-in pages. Pick another address`);
  const title = p.title.trim();
  if (!title || title.length > 80) throw new AppError("VALIDATION", "The title must be 1 to 80 characters");
  const body = p.body.replace(/\r\n/g, "\n");
  if (body.trim() === "") throw new AppError("VALIDATION", "The page is empty");
  if (body.length > CUSTOM_DOC_BODY_MAX) throw new AppError("VALIDATION", `The page can be at most ${CUSTOM_DOC_BODY_MAX} characters`);
  return db.$transaction(async (tx) => {
    const r = await tx.customDoc.upsert({ where: { slug }, create: { slug, title, body, isPublic: p.isPublic }, update: { title, body, isPublic: p.isPublic } });
    await writeAudit(tx, { ...actor, action: "docs.custom.save", targetType: "custom_doc", targetId: r.id, details: { slug, public: p.isPublic } });
    return { slug: r.slug, title: r.title, body: r.body, isPublic: r.isPublic, updatedAt: r.updatedAt };
  });
}

export async function deleteCustomDoc(db: Db, slug: string, actor: Actor): Promise<void> {
  await db.$transaction(async (tx) => {
    const r = await tx.customDoc.findUnique({ where: { slug: slug.trim().toLowerCase() } });
    if (!r) throw new AppError("NOT_FOUND", "No such page");
    await tx.customDoc.delete({ where: { id: r.id } });
    await writeAudit(tx, { ...actor, action: "docs.custom.delete", targetType: "custom_doc", targetId: r.id, details: { slug: r.slug } });
  });
}

export interface DocEntry { slug: string; title: string; custom: boolean; isPublic: boolean }
/** Built-in pages first, then the ones admins wrote. */
export async function allDocs(db: DbOrTx): Promise<DocEntry[]> {
  const pub = await getPublicDocs(db);
  const custom = await listCustomDocs(db);
  return [...DEV_DOCS.map((d) => ({ slug: d.slug as string, title: d.title as string, custom: false, isPublic: pub.includes(d.slug) })), ...custom.map((c) => ({ slug: c.slug, title: c.title, custom: true, isPublic: c.isPublic }))];
}
