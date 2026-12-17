import type { Db } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { setWebAdmin } from "./web-admins.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };
const NAME = /^[a-z0-9_-]{1,32}$/;
/** "admin" is the website's admin role, not a stored rank. It always exists and can not be edited or deleted. */
export const ADMIN_RANK = { name: "admin", display: "<red>Admin", priority: 100, staff: true, builtin: true } as const;

export interface WebRankView { name: string; display: string; priority: number; staff: boolean; builtin: boolean }

export const checkWebRankName = (raw: string): string => {
  const n = raw.trim().toLowerCase();
  if (!NAME.test(n)) throw new AppError("VALIDATION", "Website rank id must be 1 to 32 letters, digits, _ or - (example: helper)");
  if (n === ADMIN_RANK.name) throw new AppError("VALIDATION", '"admin" is the website admin role and can not be changed here');
  return n;
};

export async function listWebRanks(db: Db): Promise<WebRankView[]> {
  const rows = await db.webRank.findMany({ orderBy: [{ priority: "desc" }, { name: "asc" }] });
  return [{ ...ADMIN_RANK }, ...rows.map((r) => ({ name: r.name, display: r.display, priority: r.priority, staff: r.staff, builtin: r.builtin }))].sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
}

export async function saveWebRank(db: Db, p: { name: string; display: string; priority: number; staff: boolean }, actor: Actor): Promise<WebRankView> {
  const name = checkWebRankName(p.name);
  const display = p.display.trim();
  if (!display || display.length > 120) throw new AppError("VALIDATION", "The badge text must be 1 to 120 characters");
  if (!Number.isInteger(p.priority) || p.priority < -1000 || p.priority > 1000) throw new AppError("VALIDATION", "Priority must be a whole number from -1000 to 1000");
  return db.$transaction(async (tx) => {
    const r = await tx.webRank.upsert({ where: { name }, create: { name, display, priority: p.priority, staff: p.staff }, update: { display, priority: p.priority, staff: p.staff } });
    await writeAudit(tx, { ...actor, action: "webrank.save", targetType: "web_rank", targetId: r.id, details: { name, staff: p.staff } });
    return { name: r.name, display: r.display, priority: r.priority, staff: r.staff, builtin: r.builtin };
  });
}

export async function deleteWebRank(db: Db, rawName: string, actor: Actor): Promise<void> {
  const name = checkWebRankName(rawName);
  await db.$transaction(async (tx) => {
    const r = await tx.webRank.findUnique({ where: { name } });
    if (!r) throw new AppError("NOT_FOUND", "No such website rank");
    if (r.builtin) throw new AppError("INVALID_STATE", `"${name}" is built in and can not be deleted (you can still change how it looks)`);
    await tx.webRank.delete({ where: { id: r.id } });
    await writeAudit(tx, { ...actor, action: "webrank.delete", targetType: "web_rank", targetId: r.id, details: { name } });
  });
}

/** Gives or takes a website rank. "admin" makes the player a website admin (or not), like /tokens admin addadmin. */
export async function giveWebRank(db: Db, p: { mcAccountId: string; rank: string; give: boolean }, actor: Actor): Promise<{ changed: boolean; username: string; rank: string }> {
  const rank = p.rank.trim().toLowerCase();
  if (rank === ADMIN_RANK.name) {
    const r = await setWebAdmin(db, { mcAccountId: p.mcAccountId, admin: p.give }, actor);
    return { changed: r.changed, username: r.username, rank };
  }
  if (!NAME.test(rank)) throw new AppError("VALIDATION", "Unknown website rank");
  return db.$transaction(async (tx) => {
    const acct = await tx.minecraftAccount.findUnique({ where: { id: p.mcAccountId }, include: { user: true } });
    if (!acct) throw new AppError("NOT_FOUND", "Unknown player");
    const user = acct.user;
    if (!user || user.status !== "ACTIVE") throw new AppError("INVALID_STATE", `${acct.username} has no linked website account yet. They must register on the website and confirm with /rconfirmt first.`);
    const wr = await tx.webRank.findUnique({ where: { name: rank } });
    if (!wr) throw new AppError("NOT_FOUND", `There is no website rank "${rank}". Try /tokens admin webrank list`);
    const has = await tx.userWebRank.findUnique({ where: { userId_webRankId: { userId: user.id, webRankId: wr.id } } });
    if (p.give === !!has) return { changed: false, username: acct.username, rank };
    if (p.give) await tx.userWebRank.create({ data: { userId: user.id, webRankId: wr.id, givenBy: (actor.actorLabel ?? "").slice(0, 64) || null } });
    else await tx.userWebRank.delete({ where: { userId_webRankId: { userId: user.id, webRankId: wr.id } } });
    await writeAudit(tx, { ...actor, action: p.give ? "webrank.give" : "webrank.take", targetType: "user", targetId: user.id, details: { username: acct.username, rank } });
    return { changed: true, username: acct.username, rank };
  });
}

/** The badges of one website account, best first. A website admin always has the "admin" badge. */
export async function webRanksOf(db: Db, user: { id: string; role: string }): Promise<WebRankView[]> {
  const rows = await db.userWebRank.findMany({ where: { userId: user.id }, include: { webRank: true } });
  const list: WebRankView[] = rows.map((x) => ({ name: x.webRank.name, display: x.webRank.display, priority: x.webRank.priority, staff: x.webRank.staff, builtin: x.webRank.builtin }));
  if (user.role === "ADMIN") list.push({ ...ADMIN_RANK });
  return list.sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
}

/** Same as webRanksOf for many accounts at once (profile directory). */
export async function webRankNamesFor(db: Db, users: { id: string; role: string }[]): Promise<Map<string, WebRankView[]>> {
  const out = new Map<string, WebRankView[]>();
  if (users.length === 0) return out;
  const rows = await db.userWebRank.findMany({ where: { userId: { in: users.map((u) => u.id) } }, include: { webRank: true } });
  for (const u of users) {
    const mine: WebRankView[] = rows.filter((x) => x.userId === u.id).map((x) => ({ name: x.webRank.name, display: x.webRank.display, priority: x.webRank.priority, staff: x.webRank.staff, builtin: x.webRank.builtin }));
    if (u.role === "ADMIN") mine.push({ ...ADMIN_RANK });
    out.set(u.id, mine.sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name)));
  }
  return out;
}
