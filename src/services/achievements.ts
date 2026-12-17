/**
 * Badges that are earned, not bought. Nothing is stored: they are worked out from numbers the site already has,
 * so they can never be handed out wrongly or go out of date.
 */
export interface AchievementInput { playtimeSeconds: number; votes: number; purchases: number; websiteDays: number; premium: boolean; shopItems: number; webRankCount: number }
export interface Achievement { id: string; icon: string; name: string; text: string; color: string; earned: boolean; progress: number; goal: number; unit: string }

interface Def { id: string; icon: string; name: string; text: string; color: string; unit: string; goal: number; value: (i: AchievementInput) => number }
const hours = (i: AchievementInput) => Math.floor(i.playtimeSeconds / 3600);

export const ACHIEVEMENTS: readonly Def[] = [
  { id: "hour-1", icon: "🕐", name: "First hour", text: "Played for 1 hour.", color: "#a1a1aa", unit: "hours", goal: 1, value: hours },
  { id: "hour-10", icon: "🎮", name: "Regular", text: "Played for 10 hours.", color: "#60a5fa", unit: "hours", goal: 10, value: hours },
  { id: "hour-50", icon: "🛡️", name: "Dedicated", text: "Played for 50 hours.", color: "#34d399", unit: "hours", goal: 50, value: hours },
  { id: "hour-100", icon: "🏅", name: "Veteran", text: "Played for 100 hours.", color: "#fbbf24", unit: "hours", goal: 100, value: hours },
  { id: "hour-500", icon: "🏆", name: "Legend", text: "Played for 500 hours.", color: "#f472b6", unit: "hours", goal: 500, value: hours },
  { id: "vote-1", icon: "🗳️", name: "Voter", text: "Voted for the server.", color: "#a1a1aa", unit: "votes", goal: 1, value: (i) => i.votes },
  { id: "vote-25", icon: "📣", name: "Super voter", text: "Voted 25 times.", color: "#38bdf8", unit: "votes", goal: 25, value: (i) => i.votes },
  { id: "vote-100", icon: "🌟", name: "Vote hero", text: "Voted 100 times.", color: "#facc15", unit: "votes", goal: 100, value: (i) => i.votes },
  { id: "buy-1", icon: "🛒", name: "Shopper", text: "Bought something in the store.", color: "#a1a1aa", unit: "purchases", goal: 1, value: (i) => i.purchases },
  { id: "buy-10", icon: "🛍️", name: "Big spender", text: "Made 10 purchases.", color: "#fb923c", unit: "purchases", goal: 10, value: (i) => i.purchases },
  { id: "web-30", icon: "📅", name: "Month one", text: "A member of the website for 30 days.", color: "#a1a1aa", unit: "days", goal: 30, value: (i) => i.websiteDays },
  { id: "web-180", icon: "🗓️", name: "Half a year", text: "A member for 180 days.", color: "#2dd4bf", unit: "days", goal: 180, value: (i) => i.websiteDays },
  { id: "web-365", icon: "🎂", name: "One year", text: "A member for a whole year.", color: "#f472b6", unit: "days", goal: 365, value: (i) => i.websiteDays },
  { id: "premium", icon: "✅", name: "Premium player", text: "Joins with a paid Minecraft account.", color: "#22c55e", unit: "", goal: 1, value: (i) => (i.premium ? 1 : 0) },
  { id: "collector", icon: "🎨", name: "Collector", text: "Owns 5 items from the profile shop.", color: "#c084fc", unit: "items", goal: 5, value: (i) => i.shopItems },
  { id: "team", icon: "🧰", name: "Team member", text: "Has a website rank.", color: "#f59e0b", unit: "", goal: 1, value: (i) => (i.webRankCount > 0 ? 1 : 0) },
];

export function achievementsFor(i: AchievementInput): Achievement[] {
  return ACHIEVEMENTS.map((d) => {
    const v = d.value(i);
    return { id: d.id, icon: d.icon, name: d.name, text: d.text, color: d.color, earned: v >= d.goal, progress: Math.min(v, d.goal), goal: d.goal, unit: d.unit };
  });
}
