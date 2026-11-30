import type { Player, Server, Sponsored } from "@/lib/types";

// Phase 1 mock data. Names, servers and links are made up; nothing here is a real person or server.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Fixed so the static build and the browser agree on the first render; countdowns tick from here. */
export const MOCK_NOW = Date.UTC(2026, 10, 29, 18, 0, 0);

export const PLAYERS: Player[] = [
  { id: "p1", avatar: "/assets/rivals/avatars/kova.webp", name: "Kova_US", platform: "playstation", online: true, bio: "Roam the monuments, hold the base on raid nights. Looking for a steady trio for monthly wipes.", hours: 1420, kills: 1842, deaths: 949, wipes: 63, raids: 118, exp: 28614, country: "US", groupSize: "Trio", score: 1512, level: 37, region: "NA East", tags: ["PvP Roamer", "Mic Required", "Trio"], socials: { discord: "#", twitch: "#" } },
  { id: "p2", avatar: "/assets/rivals/avatars/slumpz.webp", name: "Slumpz", platform: "steam", online: true, bio: "Base designer and electrician. You bring the sulfur, I bring the honeycomb.", hours: 2786, kills: 3271, deaths: 1094, wipes: 141, raids: 207, exp: 51207, country: "GB", groupSize: "Duo", score: 2214, level: 58, region: "EU", tags: ["Builder", "Electrician", "Duo"], socials: { discord: "#", youtube: "#" }, likesYou: true },
  { id: "p3", avatar: "/assets/rivals/avatars/mira.webp", name: "Mira_FPS", platform: "playstation", online: false, bio: "Chill farmer, night owl. Happy to run the furnaces while you roam.", hours: 613, kills: 967, deaths: 702, wipes: 29, raids: 41, exp: 14388, country: "AU", groupSize: "Duo", score: 884, level: 21, region: "OCE", tags: ["Farmer", "Night Owl"], socials: { twitch: "#" }, likesYou: true },
  { id: "p4", avatar: "/assets/rivals/avatars/dreadnought.webp", name: "Dreadnought", platform: "steam", online: true, bio: "Clan raid lead. Comms on, wipe-day grinder, rockets on standby.", hours: 4127, kills: 5408, deaths: 1563, wipes: 198, raids: 466, exp: 77950, country: "US", groupSize: "Quad", score: 3905, level: 74, region: "NA Central", tags: ["Raider", "Clan", "Mic Required"], socials: { discord: "#", kick: "#", youtube: "#" } },
];

export const SERVERS: Server[] = [
  { id: "s1", mapImage: "/assets/rivals/maps/map-1.webp", name: "[NA] KOBA 2x Trio | Weekly", family: "console", platforms: ["xbox", "playstation"], region: "NA East", mapSize: 3500, mapSeed: 81241, mapUrl: "https://rcemaps.com/", players: 184, maxPlayers: 200, queue: 12, fps: 58, gather: "2x", wipeSchedule: "Weekly", lastWipeAt: MOCK_NOW - 3 * HOUR, hashtags: ["2x", "trio", "weekly"], wipeAt: MOCK_NOW + 6 * DAY + 21 * HOUR, socials: { discord: "#", twitch: "#", website: "#" }, connect: "Search “KOBA 2x Trio” in Play → Community" },
  { id: "s2", mapImage: "/assets/rivals/maps/map-2.webp", name: "[EU] Ironveil Vanilla+ | Monthly", family: "pc", platforms: ["steam"], region: "EU", mapSize: 4250, mapSeed: 55120, mapUrl: "https://just-wiped.net/rust-maps", players: 241, maxPlayers: 250, queue: 27, fps: 61, gather: "1x", wipeSchedule: "Monthly", lastWipeAt: MOCK_NOW - 9 * DAY - 4 * HOUR, hashtags: ["vanilla", "monthly", "noBP"], wipeAt: MOCK_NOW + 21 * DAY + 2 * HOUR, socials: { discord: "#", youtube: "#", website: "#" }, connect: "client.connect eu.ironveil.gg:28015" },
  { id: "s3", mapImage: "/assets/rivals/maps/map-3.webp", name: "[OCE] Outpost 5x Solo/Duo | Weekly", family: "console", platforms: ["xbox", "playstation"], region: "OCE", mapSize: 3000, mapSeed: 70333, mapUrl: "https://rcemaps.com/", players: 63, maxPlayers: 100, queue: 0, fps: 60, gather: "5x", wipeSchedule: "Weekly", lastWipeAt: MOCK_NOW - 2 * DAY - 6 * HOUR, hashtags: ["5x", "soloDuo", "kits"], wipeAt: MOCK_NOW + 4 * DAY + 18 * HOUR, socials: { discord: "#" }, connect: "Search “Outpost 5x” in Play → Community" },
];

/** Native ads, shown in the same card design and clearly labelled. None in the preview. */
export const SPONSORED_PLAYERS: Sponsored<Player>[] = [];
export const SPONSORED_SERVERS: Sponsored<Server>[] = [];

/** The signed-in demo player. */
export const ME: Player = { id: "me", name: "you_koba", platform: "playstation", online: true, bio: "Your bio shows here. Tell rivals how you play.", hours: 500, kills: 1320, deaths: 550, wipes: 34, raids: 47, exp: 15400, country: "US", groupSize: "Duo", score: 1500, level: 22, region: "EU", tags: ["PvP", "Builder"], socials: { discord: "#" } };
