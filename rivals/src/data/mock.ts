import type { Player, Sponsored } from "@/lib/types";

// Sample data for the website preview. Names and links are made up; nothing here is a real person.

/** Fixed so the static build and the browser agree on the first render; countdowns tick from here. */
export const MOCK_NOW = Date.UTC(2026, 10, 29, 18, 0, 0);

export const PLAYERS: Player[] = [
  { id: "p1", avatar: "/assets/rivals/avatars/kova.webp", name: "Kova_US", platform: "playstation", online: true, bio: "Roam the monuments, hold the base on raid nights. Looking for a steady trio for monthly wipes.", hours: 1420, kills: 1842, deaths: 949, wipes: 63, raids: 118, exp: 28614, country: "US", groupSize: "Trio", score: 1512, level: 37, region: "NA East", tags: ["PvP Roamer", "Mic Required", "Trio"], socials: { discord: "#", twitch: "#" } },
  { id: "p2", avatar: "/assets/rivals/avatars/slumpz.webp", name: "Slumpz", platform: "steam", online: true, bio: "Base designer and electrician. You bring the sulfur, I bring the honeycomb.", hours: 2786, kills: 3271, deaths: 1094, wipes: 141, raids: 207, exp: 51207, country: "GB", groupSize: "Duo", score: 2214, level: 58, region: "EU", tags: ["Builder", "Electrician", "Duo"], socials: { discord: "#", youtube: "#" }, likesYou: true },
  { id: "p3", avatar: "/assets/rivals/avatars/mira.webp", name: "Mira_FPS", platform: "playstation", online: false, bio: "Chill farmer, night owl. Happy to run the furnaces while you roam.", hours: 613, kills: 967, deaths: 702, wipes: 29, raids: 41, exp: 14388, country: "AU", groupSize: "Duo", score: 884, level: 21, region: "OCE", tags: ["Farmer", "Night Owl"], socials: { twitch: "#" }, likesYou: true },
  { id: "p4", avatar: "/assets/rivals/avatars/dreadnought.webp", name: "Dreadnought", platform: "steam", online: true, bio: "Clan raid lead. Comms on, wipe-day grinder, rockets on standby.", hours: 4127, kills: 5408, deaths: 1563, wipes: 198, raids: 466, exp: 77950, country: "US", groupSize: "Quad", score: 3905, level: 74, region: "NA Central", tags: ["Raider", "Clan", "Mic Required"], socials: { discord: "#", kick: "#", youtube: "#" } },
];


/** The signed-in demo player. */
export const ME: Player = { id: "me", name: "you_koba", platform: "playstation", online: true, bio: "Your bio shows here. Tell rivals how you play.", hours: 500, kills: 1320, deaths: 550, wipes: 34, raids: 47, exp: 15400, country: "US", groupSize: "Duo", score: 1500, level: 22, region: "EU", tags: ["PvP", "Builder"], socials: { discord: "#" } };

/** Native ads, shown in the same card design and clearly labelled. None in the preview. */
export const SPONSORED_PLAYERS: Sponsored<Player>[] = [];
