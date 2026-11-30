// The achievement list, shared by the Achievements page and the player overview.
// Badges: Vector Ranks Pack by RhosGFX (CC0), v1 outline Shield set, in /assets/achievements/ (see SOURCE.txt there).
// Common = bronze/silver, rare = gold, epic = ruby/amethyst, legendary = master; the level climbs with difficulty.
// The badge material and level follow how hard the achievement is.

export const ACHIEVEMENTS = [
  { key: "first", label: "First Blood", desc: "Land your first kill", rarity: "common", test: (p) => p.kills > 0 },
  { key: "survivor", label: "Survivor", desc: "Play for 50 hours", rarity: "common", test: (p) => p.playtime >= 3000 },
  { key: "trader", label: "Trader", desc: "Complete a shop order", rarity: "common", test: (_p, orders) => orders.some((order) => order.status === "delivered") },
  { key: "streak", label: "On a Roll", desc: "Hold a 5 day streak", rarity: "rare", test: (p) => p.streak >= 5 },
  { key: "century", label: "Century", desc: "Reach 100 lifetime kills", rarity: "rare", test: (p) => p.kills >= 100 },
  { key: "pass", label: "Pass Holder", desc: "Reach battle pass tier 10", rarity: "epic", test: (_p, _orders, tier) => tier >= 10 },
  { key: "sharpshooter", label: "Sharpshooter", desc: "Take down 50 scientists", rarity: "epic", test: (p) => p.scientistKills >= 50 },
  { key: "vip", label: "VIP", desc: "Support the server with VIP", rarity: "legendary", test: (p) => p.vip },
];

export const badgeSrc = (key) => `/assets/achievements/${encodeURIComponent(key)}.svg`;
