import type { Db } from "../lib/db.ts";
import { AppError } from "../lib/errors.ts";
import { inspectImage, stripJpegMetadata, type ImageInfo } from "../lib/imageinfo.ts";
import { getSetting, setSetting } from "./settings.ts";
import { webRankNamesFor } from "./web-ranks.ts";
import { looksFor } from "./profile-shop.ts";

export type Kind = "avatar" | "banner";
export const BIO_MAX = 300;
export const UPLOAD_COOLDOWN_MS = 10_000;
/** Still pictures (everyone) and moving pictures (staff only). */
export const LIMITS = {
  avatar: { still: 512_000, moving: 1_000_000, minSide: 32, maxSide: 1024 },
  banner: { still: 1_500_000, moving: 2_500_000, minSide: 100, maxSide: 2400 },
} as const;
const STAFF_RANKS_KEY = "profiles.staff_ranks";

export const parseRankList = (raw: string): string[] =>
  [...new Set(raw.toLowerCase().split(/[\s,;]+/).map((x) => x.replace(/[^a-z0-9_-]/g, "")).filter(Boolean))].slice(0, 30);
export async function getStaffRanks(db: Db): Promise<string[]> { return parseRankList((await getSetting(db, STAFF_RANKS_KEY)) ?? ""); }
export async function setStaffRanks(db: Db, raw: string): Promise<string[]> {
  const list = parseRankList(raw);
  await setSetting(db, STAFF_RANKS_KEY, list.join(","));
  return list;
}

/** Staff = a website admin, someone with a website rank marked as staff, or a player holding one of the ranks the admin listed as "staff ranks". */
export async function isStaff(db: Db, user: { id: string; role: string }): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  if ((await db.userWebRank.count({ where: { userId: user.id, webRank: { staff: true } } })) > 0) return true;   // a website rank marked "counts as staff"
  const ranks = await getStaffRanks(db);
  if (ranks.length === 0) return false;
  const acct = await db.minecraftAccount.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!acct) return false;
  return (await db.accountRank.count({ where: { mcAccountId: acct.id, rank: { name: { in: ranks } } } })) > 0;
}

export function cleanBio(raw: string): string {
  const t = raw.replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (t.length > BIO_MAX) throw new AppError("VALIDATION", `Your bio can be at most ${BIO_MAX} characters`);
  return t;
}

/** Text changes do not touch `updatedAt`: that clock is for pictures only (upload wait and picture cache refresh). */
export async function saveProfileText(db: Db, userId: string, p: { bio: string; isPublic: boolean }): Promise<void> {
  const bio = cleanBio(p.bio);
  await db.profile.upsert({ where: { userId }, create: { userId, bio, isPublic: p.isPublic, updatedAt: new Date(0) }, update: { bio, isPublic: p.isPublic } });
}

/** Checks a picture someone uploaded and returns the bytes to store. Throws a plain-English reason when it is not allowed. */
export function checkProfileImage(kind: Kind, bytes: Uint8Array, staff: boolean): { info: ImageInfo; data: Uint8Array } {
  const lim = LIMITS[kind];
  if (bytes.length === 0) throw new AppError("VALIDATION", "That picture file is empty");
  if (bytes.length > Math.max(lim.still, lim.moving)) throw new AppError("VALIDATION", `That picture is too big (at most ${Math.floor(lim.still / 1000)} KB${staff ? `, ${Math.floor(lim.moving / 1000)} KB if it moves` : ""})`);
  const info = inspectImage(bytes);
  if (info.animated && !staff) throw new AppError("VALIDATION", "Moving pictures (animated GIF, PNG or WebP) are for staff only. Please upload a still picture (PNG, JPG or WebP)");
  if (bytes.length > (info.animated ? lim.moving : lim.still)) throw new AppError("VALIDATION", `That picture is too big (at most ${Math.floor((info.animated ? lim.moving : lim.still) / 1000)} KB)`);
  if (info.width < lim.minSide || info.height < lim.minSide) throw new AppError("VALIDATION", `That picture is too small (at least ${lim.minSide} pixels on each side)`);
  if (info.width > lim.maxSide || info.height > lim.maxSide) throw new AppError("VALIDATION", `That picture is too large (at most ${lim.maxSide} pixels on each side)`);
  if (kind === "avatar" && Math.max(info.width, info.height) > 3 * Math.min(info.width, info.height)) throw new AppError("VALIDATION", "An avatar should be roughly square");
  return { info, data: info.mime === "image/jpeg" ? stripJpegMetadata(bytes) : bytes };
}

export async function saveProfileImage(db: Db, user: { id: string; role: string }, kind: Kind, bytes: Uint8Array, now: Date = new Date()): Promise<ImageInfo> {
  const staff = await isStaff(db, user);
  const { info, data } = checkProfileImage(kind, bytes, staff);
  const prev = await db.profile.findUnique({ where: { userId: user.id }, select: { updatedAt: true } });
  if (prev && now.getTime() - prev.updatedAt.getTime() < UPLOAD_COOLDOWN_MS) throw new AppError("VALIDATION", "Please wait a few seconds before uploading again");
  const f = kind === "avatar" ? { avatar: new Uint8Array(data), avatarMime: info.mime } : { banner: new Uint8Array(data), bannerMime: info.mime };
  await db.profile.upsert({ where: { userId: user.id }, create: { userId: user.id, ...f, updatedAt: now }, update: { ...f, updatedAt: now } });
  return info;
}

export async function clearProfileImage(db: Db, userId: string, kind: Kind, now: Date = new Date()): Promise<void> {
  const f = kind === "avatar" ? { avatar: null, avatarMime: null } : { banner: null, bannerMime: null };
  await db.profile.updateMany({ where: { userId }, data: { ...f, updatedAt: now } });
}

/** Moving pictures are only for staff: if someone loses staff status, their moving picture is removed the next time it is checked. */
export async function dropMovingIfNotStaff(db: Db, user: { id: string; role: string }): Promise<void> {
  if (await isStaff(db, user)) return;
  const p = await db.profile.findUnique({ where: { userId: user.id } });
  if (!p) return;
  for (const [kind, data] of [["avatar", p.avatar], ["banner", p.banner]] as const) {
    if (data && inspectImageSafe(data)?.animated) await clearProfileImage(db, user.id, kind);
  }
}
function inspectImageSafe(b: Uint8Array): ImageInfo | null { try { return inspectImage(b); } catch { return null; } }

const NAME = /^[A-Za-z0-9_]{1,16}$/;

/** The extra numbers shown on a profile page. Everything comes from data the site already has. */
export interface ProfileExtras {
  purchases: number; votes: number; accountType: "PREMIUM" | "OFFLINE"; websiteSince: Date; onlineNow: boolean;
  /** Place by playtime among all players (null when the player is hidden or banned from the leaderboard). */
  playtimePlace: number | null; players: number;
}
export const ONLINE_WINDOW_MS = 6 * 60_000;
export async function loadProfileExtras(db: Db, p: { userId: string; accountId: string; playtimeSeconds: number; lastSeenAt: Date; showTokens: boolean }, now: Date = new Date()): Promise<ProfileExtras> {
  const [purchases, votes, user, ahead, players] = await Promise.all([
    db.purchase.count({ where: { mcAccountId: p.accountId, status: "DELIVERED" } }),
    db.voteRecord.count({ where: { mcAccountId: p.accountId } }),
    db.user.findUnique({ where: { id: p.userId }, select: { accountType: true, createdAt: true } }),
    p.showTokens ? db.minecraftAccount.count({ where: { lbHidden: false, lbBanned: false, playtimeTotalSeconds: { gt: p.playtimeSeconds } } }) : Promise.resolve(0),
    db.minecraftAccount.count({ where: { lbHidden: false, lbBanned: false } }),
  ]);
  return {
    purchases, votes, accountType: user?.accountType ?? "OFFLINE", websiteSince: user?.createdAt ?? now,
    onlineNow: now.getTime() - p.lastSeenAt.getTime() < ONLINE_WINDOW_MS,
    playtimePlace: p.showTokens ? ahead + 1 : null, players,
  };
}

export interface PublicProfile {
  userId: string; accountId: string; displayName: string; username: string; role: string; staff: boolean;
  bio: string; isPublic: boolean; hasAvatar: boolean; hasBanner: boolean; version: number;
  playtimeSeconds: number; joinedAt: Date; lastSeenAt: Date; showTokens: boolean; balance: number | null;
}
export async function loadProfile(db: Db, name: string): Promise<PublicProfile | null> {
  if (!NAME.test(name)) return null;
  const user = await db.user.findUnique({ where: { minecraftUsernameLower: name.toLowerCase() }, include: { minecraftAccount: { include: { balance: true } }, profile: { select: { bio: true, isPublic: true, avatarMime: true, bannerMime: true, updatedAt: true } } } });
  const acct = user?.minecraftAccount;
  if (!user || !acct || user.status !== "ACTIVE") return null;
  const pr = user.profile;
  const showTokens = !acct.lbHidden && !acct.lbBanned;
  return {
    userId: user.id, accountId: acct.id, displayName: user.displayName, username: acct.username, role: user.role, staff: await isStaff(db, user),
    bio: pr?.bio ?? "", isPublic: pr?.isPublic ?? true, hasAvatar: !!pr?.avatarMime, hasBanner: !!pr?.bannerMime, version: pr?.updatedAt.getTime() ?? 0,
    playtimeSeconds: acct.playtimeTotalSeconds, joinedAt: acct.firstSeenAt, lastSeenAt: acct.lastSeenAt, showTokens, balance: showTokens ? (acct.balance?.balance ?? 0) : null,
  };
}

export const DIRECTORY_PAGE = 24;
export interface DirectoryRow { nameStyle: string | null; badges: { name: string; display: string }[]; userId: string; accountId: string; username: string; staff: boolean; hasAvatar: boolean; version: number; skinV: number | null; bio: string }

/** Public player list for the Profiles page: only active, linked players whose profile is public and who are not hidden from the leaderboard. */
export async function listProfiles(db: Db, opts: { q?: string; page?: number } = {}): Promise<{ rows: DirectoryRow[]; total: number; page: number; pages: number }> {
  const q = (opts.q ?? "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 16);
  const where = {
    status: "ACTIVE" as const,
    minecraftAccount: { is: { lbHidden: false, lbBanned: false } },
    OR: [{ profile: { is: null } }, { profile: { is: { isPublic: true } } }],
    ...(q ? { minecraftUsernameLower: { contains: q } } : {}),
  };
  const total = await db.user.count({ where });
  const pages = Math.max(1, Math.ceil(total / DIRECTORY_PAGE));
  const page = Math.min(Math.max(Math.floor(opts.page ?? 1) || 1, 1), pages);
  const users = await db.user.findMany({
    where, orderBy: [{ minecraftAccount: { lastSeenAt: "desc" } }, { id: "asc" }], skip: (page - 1) * DIRECTORY_PAGE, take: DIRECTORY_PAGE,
    include: { minecraftAccount: { select: { id: true, username: true } }, profile: { select: { bio: true, avatarMime: true, updatedAt: true } } },
  });
  const ids = users.flatMap((u) => (u.minecraftAccount ? [u.minecraftAccount.id] : []));
  const skins = ids.length ? await db.skin.findMany({ where: { mcAccountId: { in: ids } }, select: { mcAccountId: true, updatedAt: true } }) : [];
  const skinOf = new Map(skins.map((s) => [s.mcAccountId, s.updatedAt.getTime()]));
  const staffRanks = await getStaffRanks(db);
  const staffIds = new Set<string>();
  if (staffRanks.length && ids.length) for (const r of await db.accountRank.findMany({ where: { mcAccountId: { in: ids }, rank: { name: { in: staffRanks } } }, select: { mcAccountId: true } })) staffIds.add(r.mcAccountId);
  const webStaff = new Set((await db.userWebRank.findMany({ where: { userId: { in: users.map((u) => u.id) }, webRank: { staff: true } }, select: { userId: true } })).map((x) => x.userId));
  const looks = await looksFor(db, users.map((u) => u.id));
  const badgesOf = await webRankNamesFor(db, users.map((u) => ({ id: u.id, role: u.role })));
  const rows: DirectoryRow[] = users.filter((u) => u.minecraftAccount).map((u) => ({
    nameStyle: looks.get(u.id)?.name ?? null,
    badges: (badgesOf.get(u.id) ?? []).slice(0, 2).map((b) => ({ name: b.name, display: b.display })),
    userId: u.id, accountId: u.minecraftAccount!.id, username: u.minecraftAccount!.username,
    staff: u.role === "ADMIN" || webStaff.has(u.id) || staffIds.has(u.minecraftAccount!.id),
    hasAvatar: !!u.profile?.avatarMime, version: u.profile?.updatedAt.getTime() ?? 0, skinV: skinOf.get(u.minecraftAccount!.id) ?? null,
    bio: (u.profile?.bio ?? "").slice(0, 90),
  }));
  return { rows, total, page, pages };
}
