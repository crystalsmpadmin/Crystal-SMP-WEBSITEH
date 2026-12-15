import { randomInt } from "node:crypto";
import type { Db } from "../lib/db.ts";
import { isUniqueViolation } from "../lib/db.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { applyEventLocked, lockEventBalance, redeemVoucher } from "./events.ts";
import { applyLocked, lockBalance } from "./tokens.ts";

type Actor = { actorUserId?: string | null; actorLabel?: string | null };
type RedeemResult = { tokens: number; balance: number; eventName: string; tokenName: string };

export const MAX_CODES_AT_ONCE = 200;
export const MAX_AMOUNT = 1_000_000;
export const MAX_USES = 1_000_000;
const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,39}$/;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const block = (n: number) => Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export const normalizeCode = (raw: string): string => raw.trim().toUpperCase().replace(/\s+/g, "");

export interface NewCode {
  /** Your own wording (e.g. WELCOME2026). Empty = random codes are made for you. */
  code?: string;
  /** How many random codes to make (only when `code` is empty). */
  count?: number;
  /** "" or "main" = the main currency, otherwise an event's slug. */
  currency: string;
  amount: number;
  /** How many different players may use each code. */
  maxUses: number;
  expiresAt?: Date | null;
  note?: string;
}

/** Makes one custom code, or many random single-purpose ones. Returns the codes. */
export async function createCodes(db: Db, p: NewCode, actor: Actor): Promise<string[]> {
  if (!Number.isInteger(p.amount) || p.amount < 1 || p.amount > MAX_AMOUNT) throw new AppError("VALIDATION", `A code is worth 1 to ${MAX_AMOUNT} of the currency`);
  if (!Number.isInteger(p.maxUses) || p.maxUses < 1 || p.maxUses > MAX_USES) throw new AppError("VALIDATION", `A code can be used by 1 to ${MAX_USES} players`);
  if (p.expiresAt && Number.isNaN(p.expiresAt.getTime())) throw new AppError("VALIDATION", "Bad expiry date");
  const note = (p.note ?? "").trim().slice(0, 120) || null;
  const slug = p.currency.trim().toLowerCase();
  const event = slug && slug !== "main" ? await db.shopEvent.findUnique({ where: { slug } }) : null;
  if (slug && slug !== "main" && !event) throw new AppError("NOT_FOUND", `No event called "${slug}"`);

  const custom = normalizeCode(p.code ?? "");
  let list: string[];
  if (custom) {
    if (!CODE_RE.test(custom)) throw new AppError("VALIDATION", "A code is 3 to 40 letters, numbers, - or _ (no spaces)");
    list = [custom];
  } else {
    const n = p.count ?? 1;
    if (!Number.isInteger(n) || n < 1 || n > MAX_CODES_AT_ONCE) throw new AppError("VALIDATION", `Make 1 to ${MAX_CODES_AT_ONCE} codes at a time`);
    const set = new Set<string>();
    while (set.size < n) set.add(`CODE-${block(4)}-${block(4)}`);
    list = [...set];
  }
  try {
    await db.$transaction(async (tx) => {
      if (custom && await tx.eventVoucher.findUnique({ where: { code: custom }, select: { id: true } })) throw new AppError("INVALID_STATE", "That code is already an event voucher");
      await tx.redeemCode.createMany({ data: list.map((code) => ({ code, eventId: event?.id ?? null, amount: p.amount, maxUses: p.maxUses, expiresAt: p.expiresAt ?? null, note, createdBy: actor.actorLabel ?? null })) });
      await writeAudit(tx, { ...actor, action: "code.create", details: { count: list.length, amount: p.amount, currency: event?.slug ?? "main", maxUses: p.maxUses } });
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("INVALID_STATE", custom ? "That code already exists" : "A code clashed; please try again");
    throw e;
  }
  return list;
}

export async function listCodes(db: Db, limit = 100) {
  return db.redeemCode.findMany({ orderBy: { createdAt: "desc" }, take: Math.min(limit, 500), include: { event: { select: { slug: true, tokenName: true } } } });
}

export async function setCodeEnabled(db: Db, id: string, enabled: boolean, actor: Actor) {
  const r = await db.redeemCode.updateMany({ where: { id }, data: { enabled } });
  if (r.count !== 1) throw new AppError("NOT_FOUND", "Unknown code");
  await writeAudit(db, { ...actor, action: enabled ? "code.enable" : "code.disable", targetType: "code", targetId: id });
}

export async function deleteCode(db: Db, id: string, actor: Actor) {
  const r = await db.redeemCode.deleteMany({ where: { id } });
  if (r.count !== 1) throw new AppError("NOT_FOUND", "Unknown code");
  await writeAudit(db, { ...actor, action: "code.delete", targetType: "code", targetId: id });
}

/**
 * The one entry point for /redeem and the website box: an admin-made code if one matches, otherwise an event voucher.
 * Each player can use each code once; the code stops working at its limit, its expiry date, or when switched off.
 * `mainName` is what the main currency is called in the answer (the site's branding).
 */
export async function redeemAnyCode(db: Db, p: { mcAccountId: string; code: string; now?: Date; mainName?: string }): Promise<RedeemResult> {
  const code = normalizeCode(p.code);
  const known = CODE_RE.test(code) ? await db.redeemCode.findUnique({ where: { code }, select: { id: true } }) : null;
  if (!known) return redeemVoucher(db, { mcAccountId: p.mcAccountId, code: p.code, ...(p.now ? { now: p.now } : {}) });
  const now = p.now ?? new Date();
  try {
    return await db.$transaction(async (tx) => {
      if (!(await tx.minecraftAccount.findUnique({ where: { id: p.mcAccountId }, select: { id: true } }))) throw new AppError("NOT_FOUND", "Unknown player");
      const c = await tx.redeemCode.findUnique({ where: { id: known.id }, include: { event: true } });
      if (!c || !c.enabled) throw new AppError("INVALID_STATE", "This code is not active");
      if (c.expiresAt && now >= c.expiresAt) throw new AppError("INVALID_STATE", "This code has expired");
      if (c.event && (!c.event.enabled || now >= c.event.endsAt)) throw new AppError("INVALID_STATE", `The ${c.event.name} event is over`);
      if (await tx.redeemCodeUse.findUnique({ where: { codeId_mcAccountId: { codeId: c.id, mcAccountId: p.mcAccountId } } })) throw new AppError("INVALID_STATE", "You already used this code");
      const taken = await tx.$executeRaw`UPDATE redeem_codes SET uses = uses + 1 WHERE id = ${c.id}::uuid AND enabled AND uses < max_uses`;
      if (taken !== 1) throw new AppError("INVALID_STATE", "This code has been used up");
      await tx.redeemCodeUse.create({ data: { codeId: c.id, mcAccountId: p.mcAccountId } });
      const reason = `Code ${c.code}`, key = `code:${c.id}:${p.mcAccountId}`;
      if (c.event) {
        const cur = await lockEventBalance(tx, p.mcAccountId, c.event.id);
        const r = await applyEventLocked(tx, { mcAccountId: p.mcAccountId, eventId: c.event.id, amount: c.amount, kind: "VOUCHER", reason, key }, cur);
        return { tokens: c.amount, balance: r.balance, eventName: c.event.name, tokenName: c.event.tokenName };
      }
      const cur = await lockBalance(tx, p.mcAccountId);
      const r = await applyLocked(tx, { mcAccountId: p.mcAccountId, amount: c.amount, type: "CODE", idempotencyKey: key, reason }, cur);
      return { tokens: c.amount, balance: r.balance, eventName: "", tokenName: p.mainName ?? "tokens" };
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("INVALID_STATE", "You already used this code");
    throw e;
  }
}
