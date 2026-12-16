import type { DbOrTx } from "../lib/db.ts";
import { LB_LINKED_ONLY_KEY, leaderboard } from "./queries.ts";

export const TOP_PERIODS = ["alltime", "minutely", "hourly", "daily", "weekly", "monthly", "yearly"] as const;
export type TopPeriod = (typeof TOP_PERIODS)[number];

/** Start of the current minute / hour / day / week (Monday) / month / year in UTC; null for alltime. */
export function periodStart(period: TopPeriod, now: Date = new Date()): Date | null {
  const y = now.getUTCFullYear(), m = now.getUTCMonth(), d = now.getUTCDate();
  switch (period) {
    case "alltime": return null;
    case "minutely": return new Date(Date.UTC(y, m, d, now.getUTCHours(), now.getUTCMinutes()));
    case "hourly": return new Date(Date.UTC(y, m, d, now.getUTCHours()));
    case "daily": return new Date(Date.UTC(y, m, d));
    case "weekly": return new Date(Date.UTC(y, m, d - ((now.getUTCDay() + 6) % 7)));
    case "monthly": return new Date(Date.UTC(y, m, 1));
    case "yearly": return new Date(Date.UTC(y, 0, 1));
  }
}

export interface TopRow { rank: number; username: string; uuid: string; balance: number }

/**
 * The top list for the plugin's placeholders. alltime = current balance. The other periods = tokens EARNED since the period
 * started (the sum of all credits, so spending does not lower it). Hidden and leaderboard-banned players are left out as usual.
 */
export async function topForPeriod(db: DbOrTx, limit: number, period: TopPeriod, now: Date = new Date()): Promise<TopRow[]> {
  const n = Math.min(Math.max(Math.trunc(limit), 1), 50);
  const since = periodStart(period, now);
  const linkedOnly = (await db.setting.findUnique({ where: { key: LB_LINKED_ONLY_KEY } }))?.value === "1";
  if (since === null) {
    const rows = await leaderboard(db, n);
    const accounts = await db.minecraftAccount.findMany({ where: { username: { in: rows.map((r) => r.username) } }, select: { username: true, mcUuid: true, lastSeenAt: true }, orderBy: { lastSeenAt: "desc" } });
    const uuid = new Map<string, string>();
    for (const a of accounts) if (!uuid.has(a.username)) uuid.set(a.username, a.mcUuid);
    return rows.map((r) => ({ rank: r.rank, username: r.username, uuid: uuid.get(r.username) ?? "", balance: r.balance }));
  }
  const rows = await db.$queryRaw<{ username: string; uuid: string; earned: bigint }[]>`
    SELECT a.username, a.mc_uuid::text AS uuid, SUM(t.amount) AS earned
      FROM token_transactions t
      JOIN minecraft_accounts a ON a.id = t.mc_account_id
     WHERE t.amount > 0 AND t.created_at >= ${since}
       AND NOT a.lb_hidden AND NOT a.lb_banned
       AND (${!linkedOnly} OR a.user_id IS NOT NULL)
     GROUP BY a.id, a.username, a.mc_uuid
     ORDER BY earned DESC, a.username ASC
     LIMIT ${n}`;
  return rows.map((r, i) => ({ rank: i + 1, username: r.username, uuid: r.uuid, balance: Number(r.earned) }));
}
