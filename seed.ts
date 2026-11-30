import type { AdminAuditEntry, StaffNote } from "./admin.ts";
import type { SkinEntry } from "./skins.ts";
// Seed data for a fresh install. Everything here is simulated admin data –
// swap the read/write layer for a real Nitrado/GPortal RCON client when ready.

import { RUST_ITEMS } from "./catalog.ts";

export { RUST_ITEMS };

const HOUR = 60 * 60 * 1000;

export const GAMERTAGS = [
  "VexedRaccoon", "RustyNailz", "KOS_Kyle", "quietbean", "Sgt_Pepper88", "Mossy",
  "Diesel_Dan", "hazmatt", "TinFoilTim", "NoScopeNana", "Brick", "lootgoblin",
  "Sparrow", "WetSock", "C4_Carol", "doorcampdave", "PixelPete", "GrumpyGus",
];

type PlayerRow = [string, string, number, boolean, number, number, number, number, number, number, number, boolean, string];

const SEED_PLAYERS: PlayerRow[] = [
  ["VexedRaccoon", "PS5", 2, true, 4820, 412, 188, 61, 18420, 9650, 5200, true, "Roof Camp"],
  ["RustyNailz", "Xbox", 1, true, 3510, 388, 260, 44, 12240, 7300, 1800, false, "Roof Camp"],
  ["KOS_Kyle", "PS5", 0, true, 2980, 501, 512, 12, 9310, 6100, 0, false, "Door Boys"],
  ["quietbean", "Xbox", 0, true, 2610, 190, 240, 96, 7420, 4880, 3400, true, "Door Boys"],
  ["Sgt_Pepper88", "PS5", 1, true, 2210, 244, 173, 130, 6890, 4210, 900, false, "Old Guard"],
  ["Mossy", "Xbox", 0, false, 1980, 176, 355, 21, 4120, 3300, 0, false, "Door Boys"],
  ["Diesel_Dan", "PS5", 0, false, 1750, 298, 301, 5, 5280, 2980, 1200, false, "Solo"],
  ["hazmatt", "Xbox", 1, false, 1620, 233, 190, 78, 8810, 5120, 4400, true, "Old Guard"],
  ["TinFoilTim", "PS5", 0, false, 1400, 88, 402, 14, 2210, 1900, 0, false, "Solo"],
  ["NoScopeNana", "Xbox", 0, false, 1290, 141, 165, 33, 3040, 2450, 800, false, "Old Guard"],
  ["Brick", "PS5", 0, false, 1180, 265, 221, 0, 1980, 2100, 0, false, "Roof Camp"],
  ["lootgoblin", "Xbox", 0, false, 1105, 102, 288, 19, 1650, 1750, 300, false, "Solo"],
  ["Sparrow", "PS5", 0, false, 980, 77, 210, 41, 1420, 1400, 0, false, "Solo"],
  ["WetSock", "Xbox", 0, false, 860, 61, 199, 8, 990, 1150, 0, false, "Door Boys"],
  ["C4_Carol", "PS5", 1, false, 760, 188, 96, 27, 5120, 3020, 2600, true, "Old Guard"],
  ["doorcampdave", "Xbox", 0, false, 640, 45, 231, 3, 610, 880, 0, false, "Roof Camp"],
  ["PixelPete", "PS5", 0, false, 520, 33, 144, 11, 480, 720, 0, false, "Solo"],
  ["GrumpyGus", "Xbox", 0, false, 410, 29, 120, 6, 310, 640, 0, false, "Solo"],
];

const CONSOLE_SEED = [
  ["info", "Server started on port 28016 (simulated RCON)"],
  ["info", "World seed 8842310 · Procedural Map 4500"],
  ["cmd", "server.description \"2x Vanilla+ · No raiding before wipe day +1\""],
  ["info", "Loaded 18 tracked players from economy store"],
  ["info", "Battle Pass season 7 active · 20 tiers"],
  ["warn", "Vending machine at G9 restocked by VexedRaccoon"],
  ["info", "ORP zone activated for team Roof Camp (size 6)"],
  ["info", "C4_Carol redeemed VIP Loadout kit"],
  ["warn", "TinFoilTim entered a protected SRP window at Dome"],
  ["info", "hazmatt authored: 3 players online, 14 offline"],
  ["cmd", "server.save"],
  ["info", "Save complete (18 players, 3.2 MB)"],
];

const KILL_SEED = [
  ["KOS_Kyle", "TinFoilTim", "Assault Rifle", 84, true, 90],
  ["VexedRaccoon", "Mossy", "Bolt Action Rifle", 212, true, 240],
  ["RustyNailz", "Sparrow", "Custom SMG", 14, false, 400],
  ["C4_Carol", "doorcampdave", "Explosive 5.56", 31, true, 610],
  ["quietbean", "Brick", "Python", 9, false, 830],
  ["hazmatt", "PixelPete", "LR-300", 57, true, 1100],
  ["Sgt_Pepper88", "lootgoblin", "Pump Shotgun", 4, false, 1400],
  ["Diesel_Dan", "WetSock", "M39 Rifle", 132, true, 1900],
];

export const ENTITY_CATALOG: { name: string; group: string }[] = [
  { name: "40mm Smoke Screen (Deployed)", group: "Deployable" },
  { name: "SAM Site (No Power/Ammo)", group: "Deployable" },
  { name: "Auto Turret", group: "Deployable" },
  { name: "Shotgun Trap", group: "Deployable" },
  { name: "Flame Turret", group: "Deployable" },
  { name: "Bear Trap", group: "Deployable" },
  { name: "Landmine", group: "Deployable" },
  { name: "Campfire", group: "Deployable" },
  { name: "Furnace", group: "Deployable" },
  { name: "Small Stash", group: "Deployable" },
  { name: "Sleeping Bag", group: "Deployable" },
  { name: "Tool Cupboard", group: "Deployable" },
  { name: "Medium Palm Tree", group: "Foliage" },
  { name: "Short Palm Tree A", group: "Foliage" },
  { name: "Short Palm Tree B", group: "Foliage" },
  { name: "Short Palm Tree C", group: "Foliage" },
  { name: "Small Palm Tree A", group: "Foliage" },
  { name: "Small Palm Tree B", group: "Foliage" },
  { name: "Small Palm Tree C", group: "Foliage" },
  { name: "Tall Palm Tree A", group: "Foliage" },
  { name: "Tall Palm Tree B", group: "Foliage" },
  { name: "Tall Palm Tree C", group: "Foliage" },
  { name: "Medium Bush", group: "Foliage" },
  { name: "Large Bush", group: "Foliage" },
  { name: "Stone Node", group: "Ore node" },
  { name: "Metal Node", group: "Ore node" },
  { name: "Sulfur Node", group: "Ore node" },
  { name: "HQM Node", group: "Ore node" },
  { name: "Wood Box", group: "Loot box" },
  { name: "Icy Box", group: "Loot box" },
  { name: "Lockdown Box", group: "Loot box" },
  { name: "Love Box", group: "Loot box" },
  { name: "Barrel", group: "Loot box" },
  { name: "Oil Barrel", group: "Loot box" },
  { name: "Recycler", group: "Prefab" },
  { name: "Repair Bench", group: "Prefab" },
  { name: "Research Table", group: "Prefab" },
  { name: "Supply Drop", group: "Prefab" },
  { name: "Bradley APC", group: "Prefab" },
  { name: "Patrol Helicopter", group: "Prefab" },
  { name: "Chinook", group: "Prefab" },
];

export const VEHICLE_CATALOG = [
  "2 Module Car (Premade)",
  "3 Module Car (Premade)",
  "4 Module Car (Premade)",
  "Bicycle",
  "Tricycle",
  "Motorcycle",
  "Sedan",
  "Hot Air Balloon",
  "Minicopter",
  "Scrap Transport Helicopter",
  "Attack Helicopter",
  "Rowboat",
  "RHIB",
  "Tugboat",
  "Kayak",
  "Submarine Solo",
  "Submarine Duo",
  "Snowmobile",
  "Horse",
];

export const NODE_TYPES = ["Stone", "Metal", "Sulfur"] as const;
export const BOX_TYPES = ["Ore Nodes", "Wood Box", "Icy Box", "Lockdown Box", "Love Box"] as const;
export const SIGN_MATERIALS = ["Stone", "Metal", "Sulfur", "Wood", "Icy Box", "Lockdown Box", "Love Box"] as const;
export const BUILD_KINDS = ["bridge", "house", "apache", "nodeSign", "colosseum"] as const;

export type EmailDeadLetter = {
  id: string;
  emailId: string;
  from: string;
  to: string[];
  alias: string;
  target: string;
  subject: string;
  reason: string;
  at: number;
};

export type EntityCatalogEntry = { name: string; group: string };
export type LiveEntityCatalog = { source: "live"; syncedAt: number; entities: EntityCatalogEntry[]; vehicles: string[] };

export type EntityToolState = {
  spawned: {
    id: string;
    entityId: string;
    entity: string;
    player: string;
    ownerId?: string;
    by?: string;
    location: string;
    at: number;
    source: string;
    status?: "live" | "removed";
    /** Set when the bridge did not accept entity.delete; retried automatically. */
    deletePending?: boolean;
    /** Attempt counters, split by trigger. */
    deleteAutoAttempts?: number;
    deleteManualAttempts?: number;
    /** Legacy combined counter; cleared with the row and no longer incremented. */
    deleteAttempts?: number;
    deleteError?: string;
    deleteGuildId?: string;
    deletePendingAt?: number;
  }[];
  respawnGroups: { id: string; name: string; entity: string; player: string; location: string; intervalMin: number; enabled: boolean; lastRespawn: number; spawns: number }[];
  locations: { id: string; name: string; entity: string; player: string; grid: string; x: number; y: number; z: number; at: number }[];
  builds: {
    id: string;
    kind: string;
    player: string;
    grid: string;
    x: number;
    y: number;
    z: number;
    entityType: string;
    nodes: string[];
    line1?: string;
    line2?: string;
    material?: string;
    camouflage?: boolean;
    autoRespawn: boolean;
    intervalMin: number;
    lastBuilt: number;
    count: number;
  }[];
  fleet: { vehicle: string; minBattlepass: number; vipBypass: boolean; cooldownMin: number; prompt: string };
  /** Last catalog read from the server plugin through KOBAbot; null uses the bundled list. */
  catalog: LiveEntityCatalog | null;
};

function pick<T>(arr: readonly T[], i: number): T {
  return arr[i % arr.length];
}

export function createSeed() {
  const now = Date.now();

  const players = SEED_PLAYERS.map((p, i) => {
    const [gamertag, platform, auth, online, playtime, kills, deaths, scientistKills, coins, xp, bank, vip, team] = p;
    return {
      id: "p" + (i + 1),
      gamertag,
      platform,
      auth,
      online,
      playtime,
      kills,
      deaths,
      scientistKills,
      coins,
      xp,
      bank,
      vip,
      team,
      lastSeen: online ? now : now - (i + 1) * HOUR * 3,
      banned: false,
      muted: false,
      prisonUntil: 0,
      position: pick(["G9 · Dome", "I12 · Launch Site", "F7 · Outpost", "K4 · Bandit Camp", "D15 · Airfield", "J8 · Train Yard", "B6 · Fishing Village"], i),
      streak: 2 + (i % 9),
      lastDaily: 0,
      kitClaims: {} as Record<string, number>,
    };
  });

  const kills = KILL_SEED.map((k, i) => {
    const [killer, victim, weapon, distance, headshot, minutesAgo] = k as [string, string, string, number, boolean, number];
    return {
      id: "k" + (i + 1),
      ts: now - minutesAgo * 60 * 1000,
      killer,
      victim,
      weapon,
      distance,
      headshot,
    };
  });

  const consoleLines = CONSOLE_SEED.map(([level, text], i) => ({
    id: "c" + (i + 1),
    ts: now - (CONSOLE_SEED.length - i) * 4 * 60 * 1000,
    level,
    text,
  }));

  const bpFree = [
    ["500 Coins", "coins"], ["Medkit x2", "items"], ["Wood x2,000", "items"], ["1,000 XP", "xp"],
    ["Recycler", "entity"], ["Scrap x150", "items"], ["Metal Fragments x1,000", "items"], ["Assault Rifle", "items"],
    ["2,500 Coins", "coins"], ["Code Lock", "items"], ["HQM x200", "items"], ["Supply Drop", "entity"],
    ["Tool Cupboard", "entity"], ["5,000 Coins", "coins"], ["Shotgun Trap", "items"], ["Auto Turret", "items"],
    ["LR-300", "items"], ["10,000 Coins", "coins"], ["Metal Facemask", "items"], ["Elite Crate", "command"],
  ];
  const bpVip = [
    ["VIP: 1,000 Coins", "coins"], ["VIP: Bolt Action Rifle", "items"], ["VIP: 2,500 Coins", "coins"], ["VIP: Skin Crate", "command"],
    ["VIP: 5,000 Coins", "coins"], ["VIP: Recycler", "entity"], ["VIP: 7,500 Coins", "coins"], ["VIP: Raid Kit", "kit"],
    ["VIP: 10,000 Coins", "coins"], ["VIP: Auto Turret", "items"], ["VIP: 12,500 Coins", "coins"], ["VIP: Custom Sign", "command"],
    ["VIP: 15,000 Coins", "coins"], ["VIP: Supply Drop x3", "entity"], ["VIP: 20,000 Coins", "coins"], ["VIP: Metal Base Kit", "kit"],
    ["VIP: 25,000 Coins", "coins"], ["VIP: Portal Unlock", "command"], ["VIP: 30,000 Coins", "coins"], ["VIP: Wipe Crate", "kit"],
  ];

  const battlepass = {
    season: 7,
    seasonName: "Season 7 · High Voltage",
    xpPerLevel: 2500,
    startsAt: now - 11 * 24 * HOUR,
    endsAt: now + 19 * 24 * HOUR,
    levels: bpFree.map((f, i) => ({
      level: i + 1,
      free: { label: f[0], type: f[1] },
      vip: { label: bpVip[i][0], type: bpVip[i][1] },
      claimedFree: i < 11 ? 41 + ((i * 7) % 38) : 0,
      claimedVip: i < 9 ? 18 + ((i * 5) % 19) : 0,
    })),
  };

  return {
    meta: { startedAt: now, version: "1.0.0" },
    server: {
      name: "EU Monthly · 2x Vanilla+",
      host: "eu-01.nitrado.net",
      rconPort: 28016,
      platform: "PS5 / Xbox",
      map: "Procedural 4500",
      maxPlayers: 100,
      previewOnline: 84,
      status: "online",
      tick: 60,
      wipedAt: now - 12 * 24 * HOUR,
      wipeAt: now + 9 * 24 * HOUR,
      uptimeStart: now - 12 * 24 * HOUR + 4 * HOUR,
      time: 12,
      weather: "Clear",
      skipNight: false,
      autoSkipNight: false,
      modifiers: {
        pvp: "disabled",
        pvpBuildings: "disabled",
        cargoLimit: 3,
        bradleyRespawn: 30,
        codeLock: 900,
        turretRadius: 40,
        turretLimit: 12,
        demolishHammer: false,
        gatherScale: 1,
        smeltScale: 1,
        yieldScale: 1,
        toolScale: 1,
        otherScale: 1,
        farmTick: 1,
        ceilingLight: 1,
        sprinklerRadius: 1,
        decayScale: 1,
        maxSleepingBags: 5,
        sleepBagReuse: true,
      },
      bannedItems: [] as string[],
      broadcasts: [
        { id: "bc1", ts: now - 2 * HOUR, message: "Wipe is in 9 days. Raid protection is active until day 2.", audience: "game", actor: "Admin" },
        { id: "bc2", ts: now - 26 * HOUR, message: "Weekend 2x gather is live. Good luck out there.", audience: "discord", actor: "Admin" },
      ],
      schedules: [
        { id: "sc1", name: "Wipe reminder", command: "say Wipe is in 24 hours — save your loot", every: 1440, enabled: true, lastRun: now - 5 * HOUR },
        { id: "sc2", name: "Pop check", command: "playerlist", every: 60, enabled: false, lastRun: 0 },
      ],
      commandGroups: [
        { id: "cg1", name: "Raid ready", commands: ["say Raid event starts in 10 minutes", "server.save", "callheli"], enabled: true },
        { id: "cg2", name: "Nightly reset", commands: ["server.save", "weather Clear", "time 12"], enabled: false },
      ],
    },
    entityCatalog: ENTITY_CATALOG,
    vehicleCatalog: VEHICLE_CATALOG,
    features: {
      economy: true, store: true, battlepass: true, orp: true, srp: false,
      events: true, teleportsHome: true, teleportsTeam: true, dialARide: true,
      portals: false, bounties: true, prison: true, minigames: true,
      killfeed: true, alerts: true, customZones: true, nodeSigns: true, emoteBinds: true,
    },
    economy: {
      passivePerHour: 250, killReward: 175, scientistReward: 40, deathPenalty: 60,
      boost: 1, vipMultiplier: 1.25, xpPerHour: 400, xpPerKill: 120,
    },
    players,
    kills,
    console: consoleLines,
    kits: [
      { id: "kit1", name: "Starter", cooldownHours: 24, icon: "🎒", grants: 812, items: [{ name: "Wood", qty: 2000 }, { name: "Stone", qty: 1000 }, { name: "Bandage", qty: 3 }, { name: "Revolver", qty: 1 }, { name: "Sleeping Bag", qty: 1 }] },
      { id: "kit2", name: "PvP Basic", cooldownHours: 6, icon: "🔫", grants: 344, items: [{ name: "Custom SMG", qty: 1 }, { name: "Hoodie", qty: 1 }, { name: "Pants", qty: 1 }, { name: "Medkit", qty: 2 }, { name: "Gunpowder", qty: 250 }] },
      { id: "kit3", name: "Raid Ready", cooldownHours: 48, icon: "💥", grants: 96, items: [{ name: "Assault Rifle", qty: 1 }, { name: "Metal Facemask", qty: 1 }, { name: "Metal Chest Plate", qty: 1 }, { name: "Medkit", qty: 5 }, { name: "High Quality Metal", qty: 500 }] },
      { id: "kit4", name: "VIP Loadout", cooldownHours: 12, icon: "👑", grants: 178, vipOnly: true, items: [{ name: "LR-300", qty: 1 }, { name: "Road Sign Kilt", qty: 1 }, { name: "Tactical Gloves", qty: 1 }, { name: "Syringe", qty: 5 }, { name: "Low Grade Fuel", qty: 500 }] },
      { id: "kit5", name: "Builder", cooldownHours: 8, icon: "🔨", grants: 231, items: [{ name: "Wood", qty: 5000 }, { name: "Metal Fragments", qty: 2000 }, { name: "Sheet Metal Door", qty: 2 }, { name: "Code Lock", qty: 2 }, { name: "Tool Cupboard", qty: 1 }] },
    ],
    battlepass,
    store: {
      open: true,
      notice: "Wipe sale: 20% off all VIP packages.",
      revenue: 84250,
      orders: 319,
      items: [
        { id: "s1", name: "VIP Package · 30 days", type: "VIP", coins: 0, real: 8.5, limit: 1, featured: true, active: true, purchases: 64 },
        { id: "s2", name: "Raid Ready Kit", type: "Kit", coins: 12000, real: 3.5, limit: 2, featured: true, active: true, purchases: 88 },
        { id: "s3", name: "Starter Kit", type: "Kit", coins: 2500, real: 0, limit: 1, featured: false, active: true, purchases: 212 },
        { id: "s4", name: "Recycler", type: "Entity", coins: 6000, real: 0, limit: 1, featured: false, active: true, purchases: 41 },
        { id: "s5", name: "Home Teleport Unlock", type: "Teleport", coins: 4000, real: 0, limit: 1, featured: false, active: true, purchases: 77 },
        { id: "s6", name: "Supply Drop", type: "Entity", coins: 3500, real: 0, limit: 3, featured: false, active: true, purchases: 129 },
        { id: "s7", name: "Custom Sign Art", type: "Command", coins: 1500, real: 0, limit: 5, featured: false, active: false, purchases: 18 },
        { id: "s8", name: "Battle Pass VIP Track", type: "VIP", coins: 0, real: 4.99, limit: 1, featured: true, active: true, purchases: 52 },
      ],
    },
    orders: [
      { id: "KG-10421", player: "VexedRaccoon", playerId: "p1", items: [{ name: "Raid Ready Kit", qty: 1, price: 12000 }], total: 12000, status: "delivered", at: now - 2 * HOUR },
      { id: "KG-10417", player: "C4_Carol", playerId: "p15", items: [{ name: "VIP Package · 30 days", qty: 1, price: 0 }, { name: "Supply Drop", qty: 2, price: 3500 }], total: 7000, status: "queued", at: now - 26 * HOUR },
      { id: "KG-10409", player: "RustyNailz", playerId: "p2", items: [{ name: "Home Teleport Unlock", qty: 1, price: 4000 }], total: 4000, status: "delivered", at: now - 30 * HOUR },
      { id: "KG-10402", player: "quietbean", playerId: "p4", items: [{ name: "Starter Kit", qty: 2, price: 2500 }], total: 5000, status: "queued", at: now - 40 * HOUR },
      { id: "KG-10398", player: "Sgt_Pepper88", playerId: "p5", items: [{ name: "Recycler", qty: 1, price: 6000 }], total: 6000, status: "delivered", at: now - 52 * HOUR },
    ],
    events: [
      { id: "e1", name: "Capture the Zone", mode: "CTZ", state: "live", players: 14, maxPlayers: 24, round: 3, rounds: 5, prize: 5000, startsAt: now - 12 * 60 * 1000, durationMin: 45 },
      { id: "e2", name: "Team Deathmatch", mode: "TDM", state: "scheduled", players: 0, maxPlayers: 20, round: 0, rounds: 4, prize: 7500, startsAt: now + 3 * HOUR, durationMin: 40 },
      { id: "e3", name: "King of the Ring", mode: "KOTR", state: "scheduled", players: 0, maxPlayers: 30, round: 0, rounds: 3, prize: 4000, startsAt: now + 26 * HOUR, durationMin: 30 },
    ],
    orp: {
      zoneSize: 6,
      shape: "Circle",
      emote: "Wave",
      audit: [
        { ts: now - 40 * 60 * 1000, gamertag: "VexedRaccoon", action: "Zone activated", detail: "Roof Camp · size 6 · expires in 8h" },
        { ts: now - 3 * HOUR, gamertag: "Mossy", action: "Zone deactivated", detail: "Solo · logged back in" },
        { ts: now - 6 * HOUR, gamertag: "C4_Carol", action: "Override used", detail: "Admin forced zone removal for raid event" },
        { ts: now - 11 * HOUR, gamertag: "hazmatt", action: "Zone activated", detail: "Old Guard · size 6" },
        { ts: now - 22 * HOUR, gamertag: "Diesel_Dan", action: "Zone blocked", detail: "Attempted to place inside Launch Site" },
      ],
    },
    srp: {
      timetable: Array.from({ length: 7 }, (_, d) =>
        Array.from({ length: 24 }, (_, h) => (d >= 5 && (h >= 20 || h < 2)) || (d === 2 && h >= 18 && h < 21)),
      ),
    },
    teleports: {
      home: { cooldown: 300, monumentBlocked: true, vipOnly: false, emote: "Double Wave" },
      team: { cooldown: 600, monumentBlocked: false, vipOnly: true, emote: "Salute" },
      ride: { fare: 150, cooldown: 900, drivers: ["Sgt_Pepper88", "quietbean"] },
      portals: [
        { id: "pr1", name: "Outpost → Bandit", entry: "Wave", exit: "Clap", access: "Everyone", cooldown: 120, active: true },
        { id: "pr2", name: "Dome Express", entry: "Point", exit: "Thumbs Up", access: "VIP", cooldown: 300, active: false },
      ],
      cooldowns: [
        { playerId: "p2", system: "Home", remaining: 128 },
        { playerId: "p5", system: "Team", remaining: 402 },
        { playerId: "p9", system: "Dial-a-Ride", remaining: 611 },
      ],
    },
    entities: {
      spawned: [
        { id: "en1", entityId: "eid1", entity: "SAM Site (No Power/Ammo)", player: "VexedRaccoon", ownerId: "p1", by: "Admin", location: "G9 · Dome", at: now - 3 * HOUR, source: "manual", status: "live" },
        { id: "en2", entityId: "eid2", entity: "Medium Palm Tree", player: "hazmatt", ownerId: "p8", by: "Respawn group", location: "I12 · Launch Site", at: now - 9 * HOUR, source: "respawn", status: "live" },
        { id: "en3", entityId: "eid3", entity: "40mm Smoke Screen (Deployed)", player: "quietbean", ownerId: "p4", by: "Admin", location: "F7 · Outpost", at: now - 26 * HOUR, source: "location", status: "removed" },
      ],
      respawnGroups: [
        { id: "rg1", name: "Dome palm grove", entity: "Medium Palm Tree", player: "hazmatt", location: "G9 · Dome", intervalMin: 60, enabled: true, lastRespawn: now - 42 * 60 * 1000, spawns: 14 },
        { id: "rg2", name: "Outpost smoke cover", entity: "40mm Smoke Screen (Deployed)", player: "quietbean", location: "F7 · Outpost", intervalMin: 180, enabled: false, lastRespawn: now - 5 * HOUR, spawns: 6 },
      ],
      locations: [
        { id: "el1", name: "Outpost trader pad", entity: "40mm Smoke Screen (Deployed)", player: "quietbean", grid: "F7 · Outpost", x: 0, y: 0, z: 0, at: now - 30 * HOUR },
        { id: "el2", name: "Dome palm row", entity: "Tall Palm Tree A", player: "hazmatt", grid: "G9 · Dome", x: 0, y: 0, z: 0, at: now - 2 * 24 * HOUR },
      ],
      builds: [
        {
          id: "bd1", kind: "bridge", player: "Sgt_Pepper88", grid: "F7 · Outpost", x: 0, y: 0, z: 0,
          entityType: "Ore Nodes", nodes: ["Stone", "Metal", "Sulfur"], autoRespawn: true, intervalMin: 60,
          lastBuilt: now - 4 * HOUR, count: 3,
        },
        {
          id: "bd2", kind: "house", player: "quietbean", grid: "G9 · Dome", x: 0, y: 0, z: 0,
          entityType: "Ore Nodes", nodes: ["Stone", "Metal"], autoRespawn: false, intervalMin: 60,
          lastBuilt: now - 2 * 24 * HOUR, count: 1,
        },
        {
          id: "bd3", kind: "nodeSign", player: "C4_Carol", grid: "I12 · Launch Site", x: 0, y: 0, z: 0,
          entityType: "", nodes: [], line1: "KOBA GAMES", line2: "wipe day +1", material: "Stone",
          autoRespawn: false, intervalMin: 60, lastBuilt: now - 26 * HOUR, count: 1,
        },
      ],
      fleet: {
        vehicle: "2 Module Car (Premade)",
        minBattlepass: 0,
        vipBypass: false,
        cooldownMin: 15,
        prompt: "<color=#00ff00>{player}</color>, use the emote again within 10 seconds to spawn a {vehicle}.",
      },
      catalog: null,
    } satisfies EntityToolState,
    bounties: [
      { id: "b1", target: "KOS_Kyle", amount: 4000, placedBy: "quietbean", ts: now - 25 * 60 * 1000 },
      { id: "b2", target: "doorcampdave", amount: 1500, placedBy: "Sparrow", ts: now - 2 * HOUR },
    ],
    discord: {
      guildId: "1284221931473768450",
      clientId: "",
      channels: { killfeed: "#kill-feed", alerts: "#server-alerts", welcome: "#welcome", modlog: "#mod-log" },
      toggles: {
        reactionRoles: true, linkedRoles: true, welcome: true, automod: true, giveaways: true,
        polls: true, tempVoice: true, tickets: true, afk: true, killfeed: true, alerts: true,
        broadcasts: true, statChannels: true,
      },
      commands: 14,
      roleGated: true,
    },
    activity: Array.from({ length: 24 }, (_, i) => {
      const hour = (new Date().getHours() - (23 - i) + 24) % 24;
      const peak = Math.max(0, Math.sin(((hour + 2) / 24) * Math.PI * 2 - 1.2));
      return Math.round(8 + peak * 34 + (i % 3) * 2);
    }),
    audit: [
      { ts: now - 12 * 60 * 1000, actor: "System", action: "Event started", detail: "Capture the Zone · round 1" },
      { ts: now - 55 * 60 * 1000, actor: "Admin", action: "Kit granted", detail: "Raid Ready → C4_Carol" },
      { ts: now - 2 * HOUR, actor: "Admin", action: "Player banned", detail: "xX_Cheater_Xx · aimbot evidence" },
    ],
    tickets: [
      {
        id: "t1",
        playerId: "p1",
        gamertag: "VexedRaccoon",
        subject: "ORP zone disappeared after restart",
        category: "Gameplay",
        status: "open",
        createdAt: now - 3 * HOUR,
        updatedAt: now - 45 * 60 * 1000,
        messages: [
          { ts: now - 3 * HOUR, author: "VexedRaccoon", body: "My ORP zone was active before the restart and now it is gone. Can you check the audit log?" },
          { ts: now - 45 * 60 * 1000, author: "Admin", body: "Checking the zone audit now. Keep your base as it is so we can restore it." },
        ],
      },
      {
        id: "t2",
        playerId: "p4",
        gamertag: "quietbean",
        subject: "Store delivery stuck queued",
        category: "Store",
        status: "open",
        createdAt: now - 8 * HOUR,
        updatedAt: now - 8 * HOUR,
        messages: [{ ts: now - 8 * HOUR, author: "quietbean", body: "Bought the Starter Kit twice and the order still says queued." }],
      },
    ],
    accounts: [] as Account[],
    publicPages: [] as PublicPageRecord[],
    profileImages: {} as Record<string, { avatar?: string; banner?: string }>,
    emailForwards: {} as Record<string, number>,
    emailSenderHits: {} as Record<string, number[]>,
    emailDeadLetters: [] as EmailDeadLetter[],
    emailLastWebhookAt: 0,
    quotes: [] as QuoteRequest[],
    billingChanges: [] as BillingChange[],
    /** Founder lifetime slots held by open checkouts, keyed by Stripe session id; persisted so a restart cannot oversell. */
    founderHolds: [] as { key: string; accountId: string; until: number }[],
    blacklist: { guilds: [] as BlacklistEntry[], users: [] as BlacklistEntry[] },
    /** Staff dashboard (admin.koba.games): every staff action, newest first, and staff notes on accounts. */
    adminAudit: [] as AdminAuditEntry[],
    staffNotes: [] as StaffNote[],
    /** The skin store's master table (skins.ts), kept by staff. */
    skins: [] as SkinEntry[],
    bot: { lastSeen: 0, tag: "" },
  };
}

export type ConsolePlatform = "xbox" | "playstation";
export type ConsoleLink = { platform: ConsolePlatform; gamertag: string; linkedAt: number };

export type Account = {
  id: string;
  name: string;
  email?: string;
  passwordHash?: string;
  discordId?: string;
  xboxId?: string;
  kobaId?: string;
  /** Legacy primary link. New writes also populate `consoles`. */
  console?: ConsoleLink;
  /** Verified links per platform. A player may link both Xbox and PlayStation. */
  consoles?: Partial<Record<ConsolePlatform, ConsoleLink>>;
  requestedPlan?: "pro" | "max";
  /** Last paid/trial plan confirmed for this account. KOBAbot reads it from /api/internal/guild-plan. */
  plan?: "basic" | "pro" | "max";
  planStatus?: "active" | "trialing" | "past_due" | "canceled" | "unpaid" | "incomplete" | "incomplete_expired" | "paused";
  planExpiresAt?: number | null;
  planTrial?: boolean;
  /** How the subscription renews, so add-on seats only go on intervals they can share a subscription with. */
  planInterval?: "month" | "quarter" | "half" | "year";
  /** A founder lifetime plan: this tier for good, without a subscription. Its slots are the tier's own server limits. */
  planLifetime?: "pro" | "max" | null;
  lifetimePaymentIntent?: string;
  /** Founder perks (profile badge, Discord role) from a lifetime purchase. */
  founder?: boolean;
  founderAt?: number;
  /** The lifetime tier taken back by an open chargeback on its payment; given back if the dispute is won. */
  lifetimeDisputed?: "pro" | "max";
  /** Paid when every founder slot was already sold (a race): staff should refund or honour it. */
  founderOverLimit?: boolean;
  /**
   * Dispute ids that currently revoke the plan. Non-empty means the account is
   * treated as Basic by KOBAbot, even while Stripe still calls the subscription
   * active; a won dispute or a fresh payment removes its id.
   */
  chargebackDisputes?: string[];
  extraServers?: number;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  /** Discord servers this account has connected. Used by KOBAbot's plan sync. */
  guildIds?: string[];
  /** Servers the owner explicitly disconnected, so owner auto-link does not re-add them. */
  unlinkedGuildIds?: string[];
  region?: "na" | "eu" | "oce" | "asia-sa";
  /** false until a new account picks Player or Business (Discord/Xbox sign-ups that skipped the choice). */
  roleChosen?: boolean;
  /** Interest hashtags chosen in setup (at least 4), without the #. */
  interests?: string[];
  timezone?: string;
  clockFormat?: "12h" | "24h";
  /** The KOBA Rivals swipe-card profile (rivals.ts). */
  rivals?: import("./rivals.ts").RivalsProfile;
  /** Last time this player used KOBA Rivals (for the online dot). */
  rivalsSeenAt?: number;
  /** This account's PlayFab player (playfab.ts), and the stats PlayFab last reported: one KOBA Score across all games. */
  playfabId?: string;
  /** The player's PlayFab entity (title_player_account), used to read their Statistics. */
  playfabEntityId?: string;
  kobaStats?: Record<string, number>;
  statsUpdatedAt?: number;
  /** Linked Xbox / Steam achievements and the recent-unlocks feed (achievements.ts). */
  achievements?: unknown;
  /** The Microsoft refresh token for Xbox achievements, encrypted (secret-box.ts). Never shown or exported. */
  xblRefresh?: string;
  /** The KOBA username, lower case: the public page is koba.games/@username. */
  username?: string;
  /** Set while the account is deactivated or deleted; a deleted account is removed 30 days after closedAt. */
  status?: "deactivated" | "deleted";
  closedAt?: number;
  role: "owner" | "player";
  createdAt: number;
};

/**
 * One add-on change as Stripe accepted it. Kept so support can answer "why was I
 * charged $3.12" without opening the Stripe dashboard, and so an owner can see
 * the credits their removals produced.
 */
export type BillingChange = {
  id: string;
  at: number;
  accountId: string;
  email?: string;
  /** `dispute` is a chargeback: it blocked access, or a won dispute released it. */
  op: "add" | "remove" | "plan" | "cancel" | "dispute";
  quantity: number;
  interval: "month" | "quarter" | "half" | "year" | "lifetime";
  /** Set for `plan` entries: which tier was bought. */
  plan?: "pro" | "max";
  /** Extra servers after the change. */
  target: number;
  /** The single proration instant the change was priced at. */
  proratedAt: number;
  /** Change to the next invoice in minor units; null when Stripe could not price it. */
  amountDue: number | null;
  currency: string;
  status: string;
  /** Stripe's own id for this event, so a replayed webhook cannot log twice. */
  sourceId?: string;
  /** The invoice the proration will land on, once Stripe has priced it. */
  invoiceId?: string | null;
  /** Epoch seconds a scheduled cancellation takes effect. */
  endsAt?: number | null;
  /** What that invoice line actually says; may differ from the quote by tax or discounts. */
  settledAmount?: number | null;
  settledCurrency?: string | null;
};

/** Bulk-network quote request from the public pricing page. */
export type QuoteRequest = {
  id: string;
  name: string;
  email: string;
  network: string;
  servers: number;
  note: string;
  at: number;
  emailed: boolean;
  /** Staff flagged this lead as answered from the dashboard. */
  contacted?: boolean;
};

export type PublicPageContent = {
  slug: string;
  name: string;
  about: string;
  avatar?: string;
  banner?: string;
  /** The server's map picture for its KOBA Rivals card, uploaded by the owner. */
  mapImage?: string;
  /** A link to the server's map on RCE Maps (console) or Just Wiped (PC). */
  mapUrl?: string;
  /** The server's KOBA Rivals card details (rivals.ts). */
  rivals?: import("./rivals.ts").RivalsListing;
  socials: Record<string, string>;
  show: { shop: boolean; marketplace: boolean; clans: boolean };
};

export type BlacklistEntry = {
  /** Discord snowflake of the blocked server or user. */
  id: string;
  reason: string;
  at: number;
  /** Staff email that added the entry, or "Stripe dispute" for a chargeback. */
  by: string;
  /** A chargeback block is lifted when its dispute is won; a staff block never is. */
  source?: "staff" | "stripe";
  /** Stripe dispute ids that added this entry, comma separated. */
  ref?: string;
  /** A temporary block (set by a mod) stops applying after this time. */
  expiresAt?: number;
};

export type PublicPageRecord = {
  id: string;
  ownerId: string;
  guildId?: string;
  draft: PublicPageContent;
  published: PublicPageContent | null;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

export type DB = ReturnType<typeof createSeed>;
