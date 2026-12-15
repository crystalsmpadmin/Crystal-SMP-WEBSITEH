import type { Db, DbOrTx } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { applyLocked, lockBalance } from "./tokens.ts";
import { setSetting } from "./settings.ts";

/**
 * The three optional extras: a daily reward with a streak, player-to-player payments, and boost windows.
 * Each has its own on/off switch (Admin > Extras). Nothing here trusts the plugin or the browser for amounts:
 * every number comes from the settings stored on the site.
 */
type Actor = { actorUserId?: string | null; actorLabel?: string | null };

export interface ExtrasConfig {
  dailyOn: boolean; dailyBase: number; dailyBonus: number; dailyMaxStreak: number;
  payOn: boolean; payMin: number; payDailyCap: number; payFeePercent: number;
  boostMultiplier: number; boostStart: Date | null; boostEnd: Date | null; boostLabel: string;
}

export const EXTRAS_DEFAULTS: ExtrasConfig = {
  dailyOn: true, dailyBase: 1, dailyBonus: 1, dailyMaxStreak: 7,
  payOn: false, payMin: 1, payDailyCap: 100, payFeePercent: 0,
  boostMultiplier: 2, boostStart: null, boostEnd: null, boostLabel: "Double tokens",
};

const K = {
  dailyOn: "extras.daily_on", dailyBase: "extras.daily_base", dailyBonus: "extras.daily_bonus", dailyMax: "extras.daily_max_streak",
  payOn: "extras.pay_on", payMin: "extras.pay_min", payCap: "extras.pay_daily_cap", payFee: "extras.pay_fee_percent",
  bMult: "extras.boost_multiplier", bStart: "extras.boost_start", bEnd: "extras.boost_end", bLabel: "extras.boost_label",
} as const;

const MAX_REWARD = 100_000;
const MAX_BOOST = 10;

const num = (v: string | null, d: number) => { const n = v === null ? NaN : Number(v); return Number.isFinite(n) ? n : d; };
const date = (v: string | null) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; };

export async function getExtras(db: DbOrTx): Promise<ExtrasConfig> {
  const rows = await db.setting.findMany({ where: { key: { in: Object.values(K) } } });
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const g = (k: string) => m.get(k) ?? null;
  const D = EXTRAS_DEFAULTS;
  return {
    dailyOn: g(K.dailyOn) === null ? D.dailyOn : g(K.dailyOn) === "1",
    dailyBase: num(g(K.dailyBase), D.dailyBase), dailyBonus: num(g(K.dailyBonus), D.dailyBonus), dailyMaxStreak: num(g(K.dailyMax), D.dailyMaxStreak),
    payOn: g(K.payOn) === null ? D.payOn : g(K.payOn) === "1",
    payMin: num(g(K.payMin), D.payMin), payDailyCap: num(g(K.payCap), D.payDailyCap), payFeePercent: num(g(K.payFee), D.payFeePercent),
    boostMultiplier: num(g(K.bMult), D.boostMultiplier), boostStart: date(g(K.bStart)), boostEnd: date(g(K.bEnd)), boostLabel: g(K.bLabel) ?? D.boostLabel,
  };
}

const whole = (n: number, lo: number, hi: number, what: string) => {
  if (!Number.isInteger(n) || n < lo || n > hi) throw new AppError("VALIDATION", `${what} must be a whole number from ${lo} to ${hi}`);
  return n;
};

/** Saves the settings from the admin page. Everything is checked; nothing is silently clipped. */
export async function saveExtras(db: Db, c: ExtrasConfig, actor: Actor): Promise<void> {
  whole(c.dailyBase, 0, MAX_REWARD, "Daily reward");
  whole(c.dailyBonus, 0, MAX_REWARD, "Streak bonus");
  whole(c.dailyMaxStreak, 1, 365, "Streak length");
  whole(c.payMin, 1, 1_000_000, "Smallest payment");
  whole(c.payDailyCap, 1, 100_000_000, "Daily payment limit");
  whole(c.payFeePercent, 0, 50, "Fee");
  if (!Number.isFinite(c.boostMultiplier) || c.boostMultiplier < 1 || c.boostMultiplier > MAX_BOOST) throw new AppError("VALIDATION", `Boost must be between 1 and ${MAX_BOOST}`);
  if (Math.round(c.boostMultiplier * 100) !== c.boostMultiplier * 100 && Math.abs(Math.round(c.boostMultiplier * 100) - c.boostMultiplier * 100) > 1e-6) throw new AppError("VALIDATION", "Boost can have at most 2 decimals");
  if ((c.boostStart === null) !== (c.boostEnd === null)) throw new AppError("VALIDATION", "Give both a start and an end for the boost, or neither");
  if (c.boostStart && c.boostEnd && c.boostEnd <= c.boostStart) throw new AppError("VALIDATION", "The boost must end after it starts");
  const label = c.boostLabel.trim().slice(0, 40) || EXTRAS_DEFAULTS.boostLabel;
  await db.$transaction(async (tx) => {
    const set = (k: string, v: string) => setSetting(tx, k, v);
    await set(K.dailyOn, c.dailyOn ? "1" : "0"); await set(K.dailyBase, String(c.dailyBase)); await set(K.dailyBonus, String(c.dailyBonus)); await set(K.dailyMax, String(c.dailyMaxStreak));
    await set(K.payOn, c.payOn ? "1" : "0"); await set(K.payMin, String(c.payMin)); await set(K.payCap, String(c.payDailyCap)); await set(K.payFee, String(c.payFeePercent));
    await set(K.bMult, String(c.boostMultiplier)); await set(K.bStart, c.boostStart?.toISOString() ?? ""); await set(K.bEnd, c.boostEnd?.toISOString() ?? ""); await set(K.bLabel, label);
    await writeAudit(tx, { ...actor, action: "extras.save", details: { daily: c.dailyOn, pay: c.payOn, boost: c.boostMultiplier, boostStart: c.boostStart?.toISOString() ?? null, boostEnd: c.boostEnd?.toISOString() ?? null } });
  });
}

/** The boost that applies right now, or null. A multiplier of 1 is no boost. */
export function activeBoost(c: ExtrasConfig, now: Date): { multiplier: number; label: string; endsAt: Date } | null {
  if (!c.boostStart || !c.boostEnd || c.boostMultiplier <= 1) return null;
  if (now < c.boostStart || now >= c.boostEnd) return null;
  return { multiplier: c.boostMultiplier, label: c.boostLabel, endsAt: c.boostEnd };
}

export async function currentBoost(db: DbOrTx, now = new Date()) { return activeBoost(await getExtras(db), now); }

export const utcDay = (d: Date) => d.toISOString().slice(0, 10);
const prevDay = (day: string) => utcDay(new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000));

async function mustBeLinked(db: DbOrTx, mcAccountId: string, who: string) {
  const a = await db.minecraftAccount.findUnique({ where: { id: mcAccountId }, select: { userId: true } });
  const u = a?.userId ? await db.user.findUnique({ where: { id: a.userId }, select: { status: true } }) : null;
  if (u?.status !== "ACTIVE") throw new AppError("INVALID_STATE", `${who} must link a website account first`);
}

export interface DailyResult { claimed: boolean; reward: number; streak: number; balance: number; nextInSeconds: number }

/** Reward for day number `streak` (1 = first day): base + bonus for every extra day, up to the streak limit. */
export const dailyReward = (c: ExtrasConfig, streak: number) => c.dailyBase + c.dailyBonus * (Math.min(streak, c.dailyMaxStreak) - 1);

/** Claim today's reward (UTC days). A second try the same day gives claimed=false and changes nothing. */
export async function claimDaily(db: Db, p: { mcAccountId: string; now?: Date }): Promise<DailyResult> {
  const now = p.now ?? new Date();
  const cfg = await getExtras(db);
  if (!cfg.dailyOn) throw new AppError("INVALID_STATE", "The daily reward is switched off");
  await mustBeLinked(db, p.mcAccountId, "You");
  const today = utcDay(now);
  const untilReset = Math.max(1, Math.ceil((Date.parse(`${today}T00:00:00Z`) + 86_400_000 - now.getTime()) / 1000));
  return db.$transaction(async (tx) => {
    const balance = await lockBalance(tx, p.mcAccountId);   // same lock as everything else: no double claims
    const row = await tx.dailyClaim.findUnique({ where: { mcAccountId: p.mcAccountId } });
    if (row && row.lastDay === today) return { claimed: false, reward: 0, streak: row.streak, balance, nextInSeconds: untilReset };
    const streak = row && row.lastDay === prevDay(today) ? row.streak + 1 : 1;
    const reward = dailyReward(cfg, streak);
    let newBalance = balance;
    if (reward > 0) newBalance = (await applyLocked(tx, { mcAccountId: p.mcAccountId, amount: reward, type: "DAILY", idempotencyKey: `daily:${p.mcAccountId}:${today}`, reason: `Daily reward, day ${streak}`, actorLabel: "daily" }, balance)).balance;
    await tx.dailyClaim.upsert({
      where: { mcAccountId: p.mcAccountId },
      create: { mcAccountId: p.mcAccountId, lastDay: today, streak, totalClaims: 1 },
      update: { lastDay: today, streak, totalClaims: { increment: 1 }, updatedAt: now },
    });
    return { claimed: true, reward, streak, balance: newBalance, nextInSeconds: untilReset };
  });
}

export interface PayResult { sent: number; received: number; fee: number; balance: number; toName: string }

/** The fee is rounded down and burned (nobody receives it). The sender pays `amount`; the receiver gets amount - fee. */
export const feeFor = (amount: number, percent: number) => Math.floor((amount * percent) / 100);

/**
 * Sends tokens from one linked player to another. Never negative, never to yourself, with a minimum,
 * a rolling 24-hour limit per sender, and both ledger rows written in one transaction.
 */
export async function payPlayer(db: Db, p: { fromId: string; toId: string; amount: number; key: string; now?: Date }): Promise<PayResult> {
  const now = p.now ?? new Date();
  const cfg = await getExtras(db);
  if (!cfg.payOn) throw new AppError("INVALID_STATE", "Paying other players is switched off");
  if (!Number.isInteger(p.amount) || p.amount < 1) throw new AppError("VALIDATION", "Enter a whole number of tokens");
  if (p.fromId === p.toId) throw new AppError("VALIDATION", "You cannot pay yourself");
  if (p.amount < cfg.payMin) throw new AppError("VALIDATION", `The smallest payment is ${cfg.payMin}`);
  if (p.key.length < 8 || p.key.length > 100) throw new AppError("VALIDATION", "Bad payment key");
  await mustBeLinked(db, p.fromId, "You");
  await mustBeLinked(db, p.toId, "That player");
  const fee = feeFor(p.amount, cfg.payFeePercent), received = p.amount - fee;
  const to = await db.minecraftAccount.findUnique({ where: { id: p.toId }, select: { username: true } });
  return db.$transaction(async (tx) => {
    // Always lock the smaller id first so two players paying each other can never deadlock.
    const [first, second] = p.fromId < p.toId ? [p.fromId, p.toId] : [p.toId, p.fromId];
    const b1 = await lockBalance(tx, first), b2 = await lockBalance(tx, second);
    const fromBal = first === p.fromId ? b1 : b2, toBal = first === p.fromId ? b2 : b1;
    const replay = await tx.tokenTransaction.findUnique({ where: { idempotencyKey: `pay-out:${p.key}` } });
    if (replay) return { sent: -replay.amount, received, fee, balance: replay.balanceAfter, toName: to?.username ?? "?" };
    const since = new Date(now.getTime() - 86_400_000);
    const used = await tx.tokenTransaction.aggregate({ where: { mcAccountId: p.fromId, type: "TRANSFER", amount: { lt: 0 }, createdAt: { gte: since } }, _sum: { amount: true } });
    const already = -(used._sum.amount ?? 0);
    if (already + p.amount > cfg.payDailyCap) throw new AppError("INVALID_STATE", `You can send at most ${cfg.payDailyCap} per day (${Math.max(0, cfg.payDailyCap - already)} left today)`);
    const out = await applyLocked(tx, { mcAccountId: p.fromId, amount: -p.amount, type: "TRANSFER", idempotencyKey: `pay-out:${p.key}`, reason: `Paid ${to?.username ?? "a player"}`, actorLabel: "pay" }, fromBal);
    if (received > 0) await applyLocked(tx, { mcAccountId: p.toId, amount: received, type: "TRANSFER", idempotencyKey: `pay-in:${p.key}`, reason: "Payment received", actorLabel: "pay" }, toBal);
    return { sent: p.amount, received, fee, balance: out.balance, toName: to?.username ?? "?" };
  });
}

/** What the public site and the plugin may show: no secrets, just the rules. */
export async function extrasPublic(db: DbOrTx, now = new Date()) {
  const c = await getExtras(db);
  const b = activeBoost(c, now);
  return { daily: c.dailyOn ? { base: c.dailyBase, bonus: c.dailyBonus, maxStreak: c.dailyMaxStreak } : null, pay: c.payOn ? { min: c.payMin, dailyCap: c.payDailyCap, feePercent: c.payFeePercent } : null, boost: b ? { multiplier: b.multiplier, label: b.label, endsAt: b.endsAt.toISOString() } : null };
}
