import { TOP_PERIODS, topForPeriod } from "../services/top-period.ts";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../lib/db.ts";
import { AppError, isAppError } from "../lib/errors.ts";
import { consume } from "../lib/rate-limit.ts";
import { parse } from "../lib/validation.ts";
import { verifyServerRequest } from "../lib/server-auth.ts";
import { ensureMinecraftAccount, normalizeUuid } from "../services/accounts.ts";
import { adminAdjustTokens } from "../services/admin-tokens.ts";
import { confirmInGame } from "../services/linking.ts";
import { recordPlaytime } from "../services/playtime.ts";
import { getVoteConfig, getVoteMode, listVoteSites, recordVote, WEBSITE_SERVICE } from "../services/votes.ts";
import { createRank, deleteRank, grantRank, listRanks, ranksOf, revokeRank, setRankCommands, updateRank } from "../services/ranks.ts";
import { activateLicenseKey, getLicenseStatus, reasonText, refreshLicense, resetLicenseCache } from "../services/license.ts";
import { listWebAdmins, setWebAdmin } from "../services/web-admins.ts";
import { giveWebRank, listWebRanks } from "../services/web-ranks.ts";
import { createPurchase } from "../services/purchases.ts";
import { catalog, findAccountByUsername, findAccountByUuid, history, leaderboard } from "../services/queries.ts";
import { ackReward, claimRewards } from "../services/rewards.ts";
import { getEarningConfig, resolveEarningRate } from "../services/settings.ts";
import { getBalance } from "../services/tokens.ts";
import { claimDaily, currentBoost, extrasPublic, payPlayer } from "../services/extras.ts";
import { redeemAnyCode } from "../services/codes.ts";
import { getBranding } from "../services/branding.ts";
import { adminChangeEventTokens, createVouchers, deleteEvent, eventBalancesOf, eventSnapshot, allBalances, listEvents, parseEventDate, redeemVoucher, saveEvent, setEventEnabled } from "../services/events.ts";
import { setLeaderboardFlag } from "../services/leaderboard-admin.ts";
import { stripMiniMessage } from "../lib/minimessage.ts";
import { autoSkin } from "../services/skins.ts";
import { recordCheck } from "../services/uptime.ts";
import { addLines, claimCommands, nextPollSeconds, recordResults } from "../services/console.ts";
import { getShopStatus } from "../services/shop-status.ts";

/**
 * Plugin <-> backend API. Every endpoint is `POST /api/server/<name>` with a JSON body and a
 * signed request (see lib/server-auth.ts). Framework independent: it takes a standard
 * Request and returns a standard Response, so the Next.js route is a one-liner:
 *
 *   export const POST = (req: Request) => handleServerApi(getPrisma(), req, { secret: process.env.NOVAVAULT_SERVER_SECRET! });
 */

export interface ServerApiOptions {
  secret: string;
  now?: () => Date;
  /** Receives one line per failure. Never contains secrets, signatures or request bodies. */
  log?: (line: string) => void;
}

const MAX_BODY_BYTES = 256 * 1024;
const PREFIX = "/api/server/";

const uuidStr = z.string().min(32).max(40);
const mcName = z.string().regex(/^[A-Za-z0-9_]{3,16}$/, "Invalid Minecraft username");
const idemKey = z.string().min(8).max(128);
const isoDate = z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s)), "Invalid date").transform((s) => new Date(s));
const seconds = z.number().int().min(0).max(10 * 24 * 3600);

export const schemas = {
  hello: z.object({
    pluginVersion: z.string().max(32).optional(),
    serverVersion: z.string().max(64).optional(),
    onlineMode: z.boolean(),
    secondsPerToken: z.number().int().optional(),
  }),
  join: z.object({ mcUuid: uuidStr, username: mcName }),
  playtime: z.object({
    mcUuid: uuidStr, username: mcName, idempotencyKey: idemKey,
    eligibleSeconds: seconds, afkSeconds: seconds.default(0),
    periodStart: isoDate, periodEnd: isoDate,
    secondsPerToken: z.number().int().optional(),
  }),
  balance: z.object({ mcUuid: uuidStr.optional(), username: mcName.optional() })
    .refine((t) => Boolean(t.mcUuid) !== Boolean(t.username), "Give exactly one of mcUuid or username"),
  events: z.object({ mcUuid: uuidStr }),
  eventsync: z.object({ mcUuids: z.array(uuidStr).max(500), topSize: z.number().int().min(0).max(25).default(0) }),
  redeem: z.object({ mcUuid: uuidStr, code: z.string().min(1).max(64) }),
  daily: z.object({ mcUuid: uuidStr }),
  pay: z.object({ fromUuid: uuidStr, toUsername: mcName, amount: z.number().int().min(1).max(1_000_000_000), idempotencyKey: idemKey }),
  extras: z.object({}),
  event: z.object({
    action: z.enum(["create", "update", "enable", "disable", "delete", "list", "voucher", "give"]),
    slug: z.string().max(32).optional(),
    name: z.string().max(64).optional(),
    tokenName: z.string().max(40).optional(),
    startsAt: z.string().max(40).optional(),
    endsAt: z.string().max(40).optional(),
    count: z.number().int().optional(),
    tokens: z.number().int().optional(),
    amount: z.number().int().optional(),
    username: mcName.optional(),
    actorName: z.string().min(1).max(32),
  }),
  console: z.object({
    lines: z.array(z.object({ at: isoDate.optional(), level: z.string().max(12), text: z.string().max(4000) })).max(300).default([]),
    results: z.array(z.object({ id: z.string().uuid(), ok: z.boolean(), error: z.string().max(500).optional() })).max(20).default([]),
    wantCommands: z.boolean().default(true),
  }),
  skin: z.object({ mcUuid: z.string().min(32).max(36), textures: z.string().max(6000).optional() }),
  heartbeat: z.object({ players: z.number().int().min(0).max(100000), maxPlayers: z.number().int().min(0).max(100000), tps: z.number().min(0).max(1000).optional(), role: z.enum(["main", "backup"]).optional() }),
  balances: z.object({ limit: z.number().int().min(1).max(10000).default(5000) }),
  top: z.object({ limit: z.number().int().min(1).max(50).default(10), period: z.enum(TOP_PERIODS).default("alltime") }),
  history: z.object({ mcUuid: uuidStr, limit: z.number().int().min(1).max(50).default(10) }),
  confirm: z.object({ mcUuid: uuidStr, username: mcName, onlineMode: z.boolean(), code: z.string().max(64) }),
  "rewards/claim": z.object({
    onlineUuids: z.array(uuidStr).max(2000), limit: z.number().int().min(1).max(50).optional(),
  }),
  "rewards/ack": z.object({
    rewardId: z.string().min(32).max(40),
    outcome: z.enum(["DELIVERED", "FAILED", "UNCERTAIN", "RELEASED"]),
    commandsCompleted: z.number().int().min(0).max(1000).optional(),
    error: z.string().max(500).optional(),
  }),
  vote: z.object({ username: mcName, serviceName: z.string().min(1).max(64), idempotencyKey: idemKey }),
  "vote/info": z.object({}),
  shop: z.object({}),
  purchase: z.object({ mcUuid: uuidStr, productId: z.string().min(32).max(40), idempotencyKey: idemKey }),
  admin: z.object({
    action: z.enum(["give", "take", "set"]),
    target: z.object({ mcUuid: uuidStr.optional(), username: mcName.optional() })
      .refine((t) => Boolean(t.mcUuid) !== Boolean(t.username), "Give exactly one of mcUuid or username"),
    amount: z.number().int(),
    idempotencyKey: idemKey,
    actorName: z.string().min(1).max(32),
    actorUuid: uuidStr.optional(),
  }),
  rank: z.object({
    action: z.enum(["create", "delete", "update", "setcmd", "list", "give", "remove", "info"]),
    name: z.string().max(32).optional(),
    displayName: z.string().max(120).optional(),
    priority: z.number().int().optional(),
    animated: z.boolean().optional(),
    lpGroup: z.string().max(64).optional(),
    tabPrefix: z.string().max(120).optional(),
    kind: z.enum(["grant", "revoke"]).optional(),
    commands: z.array(z.string().max(300)).max(10).optional(),
    username: mcName.optional(),
    actorName: z.string().min(1).max(32),
  }),
  license: z.object({
    action: z.enum(["status", "set", "check"]),
    key: z.string().max(40).optional(),
    actorName: z.string().min(1).max(32),
  }),
  webadmin: z.object({
    action: z.enum(["add", "remove", "list"]),
    username: mcName.optional(),
    actorName: z.string().min(1).max(32),
  }),
  webrank: z.object({
    action: z.enum(["give", "remove", "list"]),
    username: mcName.optional(),
    rank: z.string().min(1).max(32).optional(),
    actorName: z.string().min(1).max(32),
  }),
  lb: z.object({
    action: z.enum(["hide", "unhide", "ban", "unban"]),
    username: mcName,
    actorName: z.string().min(1).max(32),
  }),
} as const;

type Route = keyof typeof schemas;
interface Ctx { db: Db; serverId: string; serverName: string; requestId: string; now: Date; ip: string | null }

const handlers: { [R in Route]: (c: Ctx, body: z.output<(typeof schemas)[R]>) => Promise<unknown> } = {
  async hello(c, b) {
    await c.db.serverInstance.update({
      where: { id: c.serverId },
      data: { pluginVersion: b.pluginVersion ?? null, serverVersion: b.serverVersion ?? null, onlineMode: b.onlineMode, lastError: null },
    });
    const rate = await resolveEarningRate(c.db, b.secondsPerToken);
    return { serverId: c.serverId, serverName: c.serverName, secondsPerToken: rate.secondsPerToken, serverTime: c.now.toISOString() };
  },

  async join(c, b) {
    const account = await ensureMinecraftAccount(c.db, b);
    const topRank = (await ranksOf(c.db, account.id))[0];
    const user = account.userId ? await c.db.user.findUnique({ where: { id: account.userId }, select: { status: true } }) : null;
    return {
      accountId: account.id,
      linked: user?.status === "ACTIVE",
      balance: await getBalance(c.db, account.id),
      rank: topRank ? stripMiniMessage(topRank.displayName) : "",
      rankDisplay: topRank?.displayName ?? "",
      rankAnimated: topRank?.animated ?? false,
      rankId: topRank?.name ?? "",
      playtimeTotalSeconds: account.playtimeTotalSeconds,
      playtimeCarrySeconds: account.playtimeCarrySeconds,
      secondsPerToken: (await getEarningConfig(c.db)).secondsPerToken,
    };
  },

  async vote(c, b) {
    // Website-only voting: votes that arrive from vote-list sites (Votifier) are not counted.
    if ((await getVoteMode(c.db)) === "website" && b.serviceName !== WEBSITE_SERVICE)
      return { replayed: false, awarded: 0, balance: 0, reason: "DISABLED", mcUuid: "", username: b.username };
    const account = await findAccountByUsername(c.db, b.username);
    if (!account) throw new AppError("NOT_FOUND", "That player has never joined this server, so there is no account to credit");
    const r = await recordVote(c.db, { mcAccountId: account.id, serviceName: b.serviceName, idempotencyKey: b.idempotencyKey, now: c.now });
    return { ...r, mcUuid: account.mcUuid, username: account.username };
  },

  async "vote/info"(c) {
    const [cfg, sites] = await Promise.all([getVoteConfig(c.db), listVoteSites(c.db)]);
    const mode = await getVoteMode(c.db);
    return { tokens: cfg.tokens, cooldownHours: cfg.cooldownHours, mode, sites: mode === "website" ? [] : sites };
  },

  async playtime(c, b) {
    const account = await ensureMinecraftAccount(c.db, b);
    const rate = await resolveEarningRate(c.db, b.secondsPerToken);
    const boost = await currentBoost(c.db, c.now);
    const r = await recordPlaytime(c.db, {
      mcAccountId: account.id, serverId: c.serverId, idempotencyKey: b.idempotencyKey,
      eligibleSeconds: b.eligibleSeconds, afkSeconds: b.afkSeconds,
      periodStart: b.periodStart, periodEnd: b.periodEnd, secondsPerToken: rate.secondsPerToken, ...(boost ? { multiplier: boost.multiplier } : {}), now: c.now,
    });
    return { ...r, secondsPerToken: rate.secondsPerToken, boost: boost?.multiplier ?? 1 };
  },

  async balance(c, b) {
    const account = b.mcUuid
      ? await findAccountByUuid(c.db, normalizeUuid(b.mcUuid))
      : await findAccountByUsername(c.db, b.username!);
    if (!account) return { known: false, balance: 0, linked: false, playtimeTotalSeconds: 0, playtimeCarrySeconds: 0 };
    const user = account.userId ? await c.db.user.findUnique({ where: { id: account.userId }, select: { status: true } }) : null;
    return {
      known: true, username: account.username, mcUuid: account.mcUuid,
      balance: await getBalance(c.db, account.id), linked: user?.status === "ACTIVE",
      playtimeTotalSeconds: account.playtimeTotalSeconds, playtimeCarrySeconds: account.playtimeCarrySeconds,
    };
  },

  async events(c, b) {
    const account = await findAccountByUuid(c.db, normalizeUuid(b.mcUuid));
    if (!account) return { events: [] };
    const list = await eventBalancesOf(c.db, account.id);
    return { events: list.map((e) => ({ ...e, startsAt: e.startsAt.toISOString(), endsAt: e.endsAt.toISOString() })) };
  },

  async console(c, b) {
    await addLines(c.db, b.lines);
    await recordResults(c.db, b.results);
    const commands = b.wantCommands ? await claimCommands(c.db) : [];
    return { commands, nextSeconds: await nextPollSeconds(c.db) };
  },
  /** A player joined: the plugin passes the skin they wear (SkinRestorer included). We keep our own copy as their default profile picture. */
  async skin(c, b) {
    const account = await findAccountByUuid(c.db, normalizeUuid(b.mcUuid));
    if (!account) return { result: "UNKNOWN" };
    try { return { result: await autoSkin(c.db, account, b.textures) }; } catch { return { result: "ERROR" }; }   // never fail the game for a picture
  },

  async heartbeat(c, b) { await recordCheck(c.db, { source: b.role === "backup" ? "BACKUP" : "PLUGIN", up: true, players: b.players, maxPlayers: b.maxPlayers, tps: b.tps }); return { ok: true }; },

  async balances(c, b) { return allBalances(c.db, b.limit); },

  async eventsync(c, b) { return eventSnapshot(c.db, b.mcUuids, b.topSize); },

  async redeem(c, b) {
    const account = await findAccountByUuid(c.db, normalizeUuid(b.mcUuid));
    if (!account) throw new AppError("NOT_FOUND", "Player not known yet; rejoin and try again");
    return redeemAnyCode(c.db, { mcAccountId: account.id, code: b.code, mainName: (await getBranding(c.db).catch(() => null))?.currencyMany ?? "tokens" });
  },

  async daily(c, b) {
    const account = await findAccountByUuid(c.db, normalizeUuid(b.mcUuid));
    if (!account) throw new AppError("NOT_FOUND", "Player not known yet; rejoin and try again");
    return claimDaily(c.db, { mcAccountId: account.id, now: c.now });
  },

  async pay(c, b) {
    const from = await findAccountByUuid(c.db, normalizeUuid(b.fromUuid));
    if (!from) throw new AppError("NOT_FOUND", "Player not known yet; rejoin and try again");
    const to = await findAccountByUsername(c.db, b.toUsername);
    if (!to) throw new AppError("NOT_FOUND", "That player has never joined the server");
    return payPlayer(c.db, { fromId: from.id, toId: to.id, amount: b.amount, key: `${from.id}:${b.idempotencyKey}`, now: c.now });
  },

  async extras(c) { return extrasPublic(c.db, c.now); },

  async event(c, b) {
    const actor = { actorLabel: `in-game:${b.actorName}`.slice(0, 64) };
    const need = (v: string | undefined, what: string) => { if (!v) throw new AppError("VALIDATION", `Missing ${what}`); return v; };
    const slug = () => need(b.slug, "event id");
    const view = (e: { slug: string; name: string; tokenName: string; startsAt: Date; endsAt: Date; enabled: boolean }) =>
      ({ slug: e.slug, name: e.name, tokenName: e.tokenName, startsAt: e.startsAt.toISOString(), endsAt: e.endsAt.toISOString(), enabled: e.enabled });
    switch (b.action) {
      case "list": return { events: (await listEvents(c.db)).map((e) => ({ ...view(e), status: e.status, products: e.products, vouchersLeft: e.vouchersLeft })) };
      case "create": case "update": {
        const old = b.action === "update" ? await c.db.shopEvent.findUnique({ where: { slug: slug().toLowerCase() } }) : null;
        const e = await saveEvent(c.db, {
          slug: slug(), name: b.name, tokenName: b.tokenName,
          startsAt: b.startsAt ? parseEventDate(b.startsAt, false) : old?.startsAt ?? need(undefined, "start date"),
          endsAt: b.endsAt ? parseEventDate(b.endsAt, true) : old?.endsAt ?? need(undefined, "end date"),
        }, actor, { create: b.action === "create" });
        return view(e);
      }
      case "enable": case "disable": return view(await setEventEnabled(c.db, slug(), b.action === "enable", actor));
      case "delete": await deleteEvent(c.db, slug(), actor); return { deleted: true };
      case "voucher": return { codes: await createVouchers(c.db, { slug: slug(), count: b.count ?? 1, tokens: b.tokens ?? 1 }, actor) };
      case "give": {
        const account = await findAccountByUsername(c.db, need(b.username, "player name"));
        if (!account) throw new AppError("NOT_FOUND", "That player has never joined the server");
        const amount = b.amount ?? 0;
        const r = await adminChangeEventTokens(c.db, { mcAccountId: account.id, slug: slug(), amount, key: `admin-event:${randomUUID()}` }, actor);
        return { username: account.username, ...r };
      }
    }
  },

  async top(c, b) {
    if (b.period === "alltime") {
      // same answer as before, plus the player uuid for the skin placeholders
      return { rows: await topForPeriod(c.db, b.limit, "alltime") };
    }
    return { rows: await topForPeriod(c.db, b.limit, b.period) };
  },

  async history(c, b) {
    const account = await findAccountByUuid(c.db, normalizeUuid(b.mcUuid));
    return { rows: account ? await history(c.db, account.id, b.limit) : [] };
  },

  async confirm(c, b) {
    return confirmInGame(c.db, { mcUuid: b.mcUuid, username: b.username, onlineMode: b.onlineMode, code: b.code, now: c.now });
  },

  async "rewards/claim"(c, b) {
    const rewards = await claimRewards(c.db, { serverId: c.serverId, onlineMcUuids: b.onlineUuids, limit: b.limit, now: c.now });
    return { rewards };
  },

  async "rewards/ack"(c, b) {
    return ackReward(c.db, {
      rewardId: b.rewardId, serverId: c.serverId, outcome: b.outcome,
      commandsCompleted: b.commandsCompleted, error: b.error, now: c.now,
    });
  },

  async shop(c) {
    const st = await getShopStatus(c.db);
    return { categories: await catalog(c.db), closed: st.closed ? st.message : null };
  },

  async purchase(c, b) {
    const account = await findAccountByUuid(c.db, normalizeUuid(b.mcUuid));
    const user = account?.userId ? await c.db.user.findUnique({ where: { id: account.userId } }) : null;
    if (!account || !user || user.status !== "ACTIVE") {
      throw new AppError("ACCOUNT_NOT_LINKED", "Create a website account and link it with /rconfirmt before buying");
    }
    const r = await createPurchase(c.db, {
      mcAccountId: account.id, userId: user.id, productId: b.productId, source: "GAME", idempotencyKey: b.idempotencyKey,
    });
    // Event items are paid with the event's tokens: tell the plugin what to call them and how many are left.
    let currency = "tokens", eventBalance = -1;
    if (r.purchase.eventId) {
      const ev = await c.db.shopEvent.findUnique({ where: { id: r.purchase.eventId }, select: { tokenName: true } });
      currency = ev?.tokenName ?? "event tokens";
      eventBalance = (await c.db.eventBalance.findUnique({ where: { mcAccountId_eventId: { mcAccountId: account.id, eventId: r.purchase.eventId } } }))?.balance ?? 0;
    }
    return {
      purchaseId: r.purchase.id, productName: r.purchase.productName, price: r.purchase.unitPrice,
      balance: r.balance, replayed: r.replayed, currency, eventBalance,
    };
  },

  async admin(c, b) {
    const account = b.target.mcUuid
      ? await findAccountByUuid(c.db, normalizeUuid(b.target.mcUuid))
      : await findAccountByUsername(c.db, b.target.username!);
    if (!account) throw new AppError("NOT_FOUND", "That player has never joined the server");
    const r = await adminAdjustTokens(c.db, {
      mcAccountId: account.id, action: b.action, amount: b.amount, idempotencyKey: b.idempotencyKey,
      actorLabel: `in-game:${b.actorName}`.slice(0, 64), requestId: c.requestId,
      reason: `${b.action} by ${b.actorName}`,
    });
    return { username: account.username, mcUuid: account.mcUuid, ...r };
  },

  async rank(c, b) {
    const actor = { actorLabel: `in-game:${b.actorName}`.slice(0, 64) };
    const need = (v: string | undefined, what: string) => { if (!v) throw new AppError("VALIDATION", `Missing ${what}`); return v; };
    const subst = (cmds: string[], username: string, mcUuid: string) => cmds.map((x) => x.replaceAll("{player}", username).replaceAll("{uuid}", mcUuid));
    switch (b.action) {
      case "list": return { ranks: await listRanks(c.db) };
      case "create": { const r = await createRank(c.db, { name: need(b.name, "rank name"), displayName: b.displayName, priority: b.priority, animated: b.animated, lpGroup: b.lpGroup, tabPrefix: b.tabPrefix }, actor); return { name: r.name, displayName: r.displayName }; }
      case "update": { const r = await updateRank(c.db, { name: need(b.name, "rank name"), displayName: b.displayName, priority: b.priority, animated: b.animated, lpGroup: b.lpGroup, tabPrefix: b.tabPrefix }, actor); return { name: r.name, displayName: r.displayName, priority: r.priority, animated: r.animated, lpGroup: r.lpGroup }; }
      case "delete": return deleteRank(c.db, need(b.name, "rank name"), actor);
      case "setcmd": return { commands: await setRankCommands(c.db, { name: need(b.name, "rank name"), kind: b.kind ?? "grant", commands: b.commands ?? [] }, actor) };
      case "info": {
        const account = await findAccountByUsername(c.db, need(b.username, "player name"));
        if (!account) throw new AppError("NOT_FOUND", "That player has never joined the server");
        return { username: account.username, ranks: await ranksOf(c.db, account.id) };
      }
      case "give":
      case "remove": {
        const account = await findAccountByUsername(c.db, need(b.username, "player name"));
        if (!account) throw new AppError("NOT_FOUND", "That player has never joined the server");
        const name = need(b.name, "rank name");
        if (b.action === "give") {
          const r = await grantRank(c.db, { name, mcAccountId: account.id }, { ...actor, grantedBy: actor.actorLabel });
          return { username: account.username, mcUuid: account.mcUuid, already: r.already, displayName: r.displayName, commands: subst(r.commands, account.username, account.mcUuid) };
        }
        const r = await revokeRank(c.db, { name, mcAccountId: account.id }, actor);
        return { username: account.username, mcUuid: account.mcUuid, had: r.had, commands: subst(r.commands, account.username, account.mcUuid) };
      }
    }
  },

  async license(c, b) {
    let why: string | null = null;
    if (b.action === "set") {
      if (!b.key) throw new AppError("VALIDATION", "Missing license key");
      why = await activateLicenseKey(c.db, b.key);
      resetLicenseCache();
    } else if (b.action === "check") {
      why = await refreshLicense(c.db);
      resetLicenseCache();
    }
    const st = await getLicenseStatus(c.db);
    return { licensed: st.licensed, licensee: st.licensee, expires: st.expires, hasKey: st.hasKey, reason: st.licensed ? null : (why ?? st.reason), text: st.licensed ? "" : reasonText(why ?? st.reason) };
  },

  async webadmin(c, b) {
    const actor = { actorLabel: `in-game:${b.actorName}`.slice(0, 64) };
    if (b.action === "list") return { admins: await listWebAdmins(c.db) };
    if (!b.username) throw new AppError("VALIDATION", "Missing player name");
    const account = await findAccountByUsername(c.db, b.username);
    if (!account) throw new AppError("NOT_FOUND", "That player has never joined the server");
    return setWebAdmin(c.db, { mcAccountId: account.id, admin: b.action === "add" }, actor);
  },

  async webrank(c, b) {
    if (b.action === "list") return { ranks: (await listWebRanks(c.db)).map((r) => ({ name: r.name, display: r.display, priority: r.priority, staff: r.staff })) };
    if (!b.username || !b.rank) throw new AppError("VALIDATION", "Missing player name or rank");
    const account = await findAccountByUsername(c.db, b.username);
    if (!account) throw new AppError("NOT_FOUND", "That player has never joined the server");
    return giveWebRank(c.db, { mcAccountId: account.id, rank: b.rank, give: b.action === "give" }, { actorLabel: `in-game:${b.actorName}`.slice(0, 64) });
  },

  async lb(c, b) {
    const account = await findAccountByUsername(c.db, b.username);
    if (!account) throw new AppError("NOT_FOUND", "That player has never joined the server");
    return setLeaderboardFlag(c.db, { mcAccountId: account.id, action: b.action }, { actorLabel: `in-game:${b.actorName}`.slice(0, 64) });
  },
};

function json(status: number, body: unknown, requestId: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-request-id": requestId, ...extra },
  });
}

export async function handleServerApi(db: Db, req: Request, opts: ServerApiOptions): Promise<Response> {
  const requestId = (req.headers.get("x-request-id") ?? "").slice(0, 64).replace(/[^A-Za-z0-9_-]/g, "") || randomUUID();
  const now = opts.now?.() ?? new Date();
  const fail = (e: AppError) =>
    json(e.status, { ok: false, requestId, error: { code: e.code, message: e.message, fields: e.fields, retryAfterSeconds: e.retryAfterSeconds } },
      requestId, e.retryAfterSeconds ? { "retry-after": String(e.retryAfterSeconds) } : {});

  try {
    const path = new URL(req.url).pathname;
    if (!path.startsWith(PREFIX)) throw new AppError("NOT_FOUND", "Unknown endpoint");
    const route = path.slice(PREFIX.length);
    if (!Object.hasOwn(schemas, route)) throw new AppError("NOT_FOUND", "Unknown endpoint");
    if (req.method !== "POST") {
      return json(405, { ok: false, requestId, error: { code: "VALIDATION", message: "Use POST" } }, requestId, { allow: "POST" });
    }

    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > MAX_BODY_BYTES) return json(413, { ok: false, requestId, error: { code: "VALIDATION", message: "Body too large" } }, requestId);
    const raw = await req.text();
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return json(413, { ok: false, requestId, error: { code: "VALIDATION", message: "Body too large" } }, requestId);

    const server = await verifyServerRequest(db, {
      secret: opts.secret, method: req.method, path, body: raw, now,
      headers: {
        serverName: req.headers.get("x-ts-server"), timestamp: req.headers.get("x-ts-timestamp"),
        nonce: req.headers.get("x-ts-nonce"), signature: req.headers.get("x-ts-signature"),
      },
    });
    await consume(db, `srv:${server.name}`, 1200, 60, now);

    let parsed: unknown;
    try { parsed = raw.length ? JSON.parse(raw) : {}; } catch { throw new AppError("VALIDATION", "Body is not valid JSON"); }
    const key = route as Route;
    const body = parse(schemas[key] as z.ZodType, parsed);
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const data = await (handlers[key] as (c: Ctx, b: unknown) => Promise<unknown>)(
      { db, serverId: server.id, serverName: server.name, requestId, now, ip }, body);
    return json(200, { ok: true, requestId, data }, requestId);
  } catch (e) {
    if (isAppError(e)) {
      if (e.code === "UNAUTHORIZED") opts.log?.(`[${requestId}] rejected: ${e.message}`);
      return fail(e);
    }
    opts.log?.(`[${requestId}] internal error: ${(e as Error).message}`);
    return fail(new AppError("INTERNAL", "Internal error"));
  }
}


/** Every plugin route with its fields, built from the same checks the server really applies (so the docs cannot drift from the code). */
export function describeRoutes(): { route: string; fields: { name: string; type: string; required: boolean }[]; note?: string }[] {
  return Object.entries(schemas).map(([route, schema]) => {
    try {
      const js = z.toJSONSchema(schema as never, { unrepresentable: "any" }) as { properties?: Record<string, { type?: string | string[]; enum?: unknown[]; anyOf?: { type?: string }[] }>; required?: string[] };
      const fields = Object.entries(js.properties ?? {}).map(([name, p]) => ({
        name,
        type: p.enum ? p.enum.map(String).join(" | ") : Array.isArray(p.type) ? p.type.join(" | ") : p.type ?? (p.anyOf ? p.anyOf.map((a) => a.type ?? "any").join(" | ") : "any"),
        required: (js.required ?? []).includes(name),
      }));
      return { route, fields };
    } catch { return { route, fields: [], note: "see the source (src/api/server-api.ts)" }; }
  });
}
