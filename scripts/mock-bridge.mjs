// Temporary test double for kobabot/src/services/bridge-server.js (never shipped).
import http from "node:http";

const SECRET = process.env.BRIDGE_SECRET || "test-secret-0123456789abcdef";
const GUILD = "1284221931473768450";
const HOUR = 3_600_000;

const config = {
  sections: [
    {
      id: "general",
      label: "General",
      description: "Server identity and welcome behaviour",
      fields: [
        { path: "general.name", label: "Server name", type: "text", value: "KOBA Official", help: null, multiple: false },
        { path: "general.welcome", label: "Welcome new members", type: "boolean", value: true, help: "Posts a welcome embed", multiple: false },
        { path: "general.minLevel", label: "Minimum level for daily", type: "number", value: 2, min: 0, max: 100, multiple: false },
        { path: "general.locale", label: "Locale", type: "select", value: "en", options: [{ value: "en", label: "English" }, { value: "de", label: "German" }], multiple: false },
      ],
    },
    {
      id: "economy",
      label: "Economy",
      description: "Wallet and earning rules",
      fields: [
        { path: "economy.currency", label: "Currency name", type: "text", value: "KOBA coins", multiple: false },
        { path: "economy.dailyAmount", label: "Daily reward", type: "number", value: 250, min: 0, max: 100000, multiple: false },
        { path: "economy.streak", label: "Streak rewards", type: "boolean", value: true, multiple: false },
      ],
    },
    {
      id: "killfeed",
      label: "Killfeed",
      description: "Guild, regional and global kill messages",
      fields: [
        { path: "channels.killfeed", label: "Guild killfeed channel", type: "text", value: "ch-general", multiple: false },
        { path: "killfeed.layout", label: "Guild feed message", type: "text", value: "{KillerPlayerName} eliminated {VictimPlayerName} with {Weapon}", multiple: false },
        { path: "killfeed.regionalLayout", label: "Regional feed message", type: "text", value: "{KillerPlayerName} eliminated {VictimPlayerName}", multiple: false },
        { path: "killfeed.globalLayout", label: "Global feed message", type: "text", value: "{server} · {KillerPlayerName} eliminated {VictimPlayerName}", multiple: false },
      ],
    },
  ],
};

let plan = {
  id: "basic",
  label: "Basic",
  source: null,
  trial: false,
  expiresAt: null,
  limits: { discordServers: 1, rconServers: 1, activeGiveaways: 1, scheduledTasks: 3 },
};

const servers = [
  { id: "srv1", label: "EU Monthly · 2x Vanilla+", enabled: true, connected: true, players: 43, maxPlayers: 60, queue: 2, wipes: [{ id: "w1", name: "Monthly", type: "monthly", everyHours: 720, nextWipeAt: new Date(Date.now() + 4 * 86400000).toISOString() }] },
  { id: "srv2", label: "US Weekly · Solo/Duo", enabled: true, connected: false, players: null, maxPlayers: 100, queue: 0, wipes: [] },
];

const checks = [
  { id: "permissions", label: "Bot permissions", status: "ok", detail: "I have every permission I use." },
  { id: "role-order", label: "Role order", status: "warn", detail: "I cannot give VIP above my role.", fix: { id: "role-order", label: "Move role" } },
];

const setupLayouts = [
  { id: "keep", label: "Keep my channels", description: "Only add killfeeds, a staff log and the bot panels." },
  { id: "essential", label: "Essential", description: "Start here, server feeds and a locked staff area." },
  { id: "standard", label: "Standard server", description: "Adds the shop, community and voice channels." },
  { id: "full", label: "Full community", description: "Adds the casino, clans and support tickets." },
];
const setupStyles = [
  { id: "keep", label: "Keep my settings", description: "Change no economy or game settings." },
  { id: "vanilla", label: "Vanilla", description: "Small rewards, low wagers, a light death penalty." },
  { id: "pvp", label: "Boosted PvP", description: "Big kill rewards, a heavy death penalty and higher bounties." },
  { id: "casino", label: "Casino-heavy", description: "Larger daily coins, wagers and jackpot." },
  { id: "nogames", label: "No gambling", description: "Turns the casino off. Rewards stay modest." },
];
let setupJob = null;

const shop = {
  enabled: true,
  currency: "KOBA coins",
  minted: false,
  products: [
    { id: "prod_rocket", name: "Rocket", category: "Explosives", price: 1250, quantity: 4, stock: 24, coins: 0, limitPerMember: 6, limitWindowHours: 24, gameItem: true, shortname: "ammo.rocket.basic", stackSize: 1, image: null, description: "Four rockets, straight to your inventory." },
    { id: "prod_vip", name: "VIP · 30 days", category: "Perks", price: 12000, quantity: 1, stock: null, coins: 0, limitPerMember: 1, limitWindowHours: 720, gameItem: false, shortname: null, stackSize: null, image: null, description: "Queue skip, kit and a green name." },
    { id: "prod_scrap", name: "Scrap bundle", category: "Resources", price: 450, quantity: 1000, stock: 12, coins: 0, limitPerMember: 4, limitWindowHours: 24, gameItem: true, shortname: "scrap", stackSize: 1000, image: null, description: "1000 scrap." },
  ],
  sales30d: { purchases: 184, units: 392, revenue: 268_400 },
  top: [
    { productId: "prod_rocket", name: "Rocket", purchases: 96, revenue: 120_000 },
    { productId: "prod_vip", name: "VIP · 30 days", purchases: 31, revenue: 96_000 },
    { productId: "prod_scrap", name: "Scrap bundle", purchases: 57, revenue: 25_650 },
  ],
};

const catalog = [
  { name: "Rocket", shortname: "ammo.rocket.basic", category: "Explosives", price: 1250, listed: true },
  { name: "Timed Explosive Charge", shortname: "explosive.timed", category: "Explosives", price: 2200, listed: false },
  { name: "Assault Rifle", shortname: "rifle.ak", category: "Weapons", price: 1800, listed: false },
  { name: "Sheet Metal", shortname: "sheetmetal", category: "Resources", price: 360, listed: false },
  { name: "High Quality Metal", shortname: "metal.refined", category: "Resources", price: 900, listed: false },
  { name: "Scrap", shortname: "scrap", category: "Resources", price: 450, listed: true },
];

const wipes = {
  timezone: "Europe/London",
  servers: servers.map((s) => ({ id: s.id, label: s.label })),
  types: [{ id: "bp", label: "Blueprint wipe" }, { id: "full", label: "Full wipe" }],
  profiles: [
    {
      id: "wp1", name: "Monthly full wipe", serverId: "srv1", serverLabel: servers[0].label, type: "full", typeLabel: "Full wipe",
      intervalHours: 720, nextWipeAt: Date.now() + 4 * 86400000, nextWipeLocal: "2026-11-27T19:00", minutesLeft: 5760,
      countdowns: [60, 30, 10], messages: {}, announceInGame: true, autoRestart: true, restartCommand: "restart", restartDelay: 30,
      map: { seed: 184467, worldsize: 3500, levelurl: null }, channelId: null, status: "scheduled", lastWipeAt: Date.now() - 26 * 86400000,
    },
    {
      id: "wp2", name: "Weekly BP wipe", serverId: "srv2", serverLabel: servers[1].label, type: "bp", typeLabel: "Blueprint wipe",
      intervalHours: 168, nextWipeAt: Date.now() + 2 * 86400000, nextWipeLocal: "2026-11-25T20:30", minutesLeft: 2880,
      countdowns: [30, 10], messages: {}, announceInGame: false, autoRestart: false, restartCommand: "restart", restartDelay: 0,
      map: null, channelId: null, status: "restart-off", lastWipeAt: Date.now() - 5 * 86400000,
    },
  ],
};

const channels = [
  { id: "ch-general", name: "general" },
  { id: "ch-giveaways", name: "giveaways" },
  { id: "ch-announcements", name: "announcements" },
];

const giveaways = [
  {
    id: "gv1",
    prize: "Raid Ready kit + 10,000 coins",
    winners: 2,
    status: "active",
    channelId: "ch-giveaways",
    endsAt: Date.now() + 2 * 86400000,
    createdAt: Date.now() - 3 * HOUR,
    entries: 84,
    winnerIds: [],
  },
  {
    id: "gv2",
    prize: "VIP Package · 30 days",
    winners: 1,
    status: "ended",
    channelId: "ch-giveaways",
    endsAt: Date.now() - 5 * 86400000,
    createdAt: Date.now() - 12 * 86400000,
    entries: 219,
    winnerIds: ["mock-user-42"],
  },
];

const giveawayView = (g) => ({
  ...g,
  endsAt: new Date(g.endsAt).toISOString(),
  createdAt: new Date(g.createdAt).toISOString(),
  winnerIds: Array.isArray(g.winnerIds) ? g.winnerIds : [],
});

let nextId = 1;
const linkAttempts = new Map();
const links = new Map();
const send = (res, status, payload) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(payload));
};

const readJson = async (req) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
};

const productView = (p) => ({ ...p, stock: p.stock === "" ? null : p.stock });

http
  .createServer(async (req, res) => {
    if ((req.headers.authorization || "").replace(/^Bearer /i, "") !== SECRET) return send(res, 401, { ok: false, error: "Unauthorized." });
    const url = new URL(req.url, "http://x");
    const p = url.pathname.split("/").filter(Boolean);
    const [, kind, a, b, c, d] = p;
    const method = req.method || "GET";
    const body = method === "GET" || method === "DELETE" ? {} : await readJson(req);

    if (kind === "health" && method === "GET") return send(res, 200, { ok: true, status: "ok", discordReady: true, botTag: "KOBAbot#0000", guilds: 1, ping: 40, uptimeSec: 60, memoryMb: 80, catalog: false });
    if (kind === "guilds" && a === GUILD) {
      if (!b && method === "GET") return send(res, 200, { ok: true, id: GUILD, name: "KOBA Official", icon: null, members: 8421, plan: "pro" });
      if (b === "access" && method === "GET") return send(res, 200, { ok: true, member: true, owner: false, canManage: true });
      if (b === "servers" && method === "GET") return send(res, 200, { ok: true, servers });
      if (b === "channels" && method === "GET") return send(res, 200, { ok: true, channels });
      if (b === "giveaways") {
        if (!c && method === "GET") return send(res, 200, { ok: true, giveaways: giveaways.map(giveawayView) });
        if (!c && method === "POST") {
          const prize = String(body.prize || "").trim();
          if (!prize) return send(res, 400, { ok: false, error: "Prize is required." });
          const channel = channels.find((entry) => entry.id === body.channelId);
          if (!channel) return send(res, 400, { ok: false, error: "Choose a text channel for the giveaway." });
          const giveaway = {
            id: `gv-${nextId++}`,
            prize: prize.slice(0, 200),
            winners: Math.min(25, Math.max(1, Math.trunc(Number(body.winners) || 1))),
            status: "active",
            channelId: channel.id,
            endsAt: Date.now() + Math.min(720, Math.max(1, Math.trunc(Number(body.hours) || 24))) * HOUR,
            createdAt: Date.now(),
            entries: 0,
            winnerIds: [],
          };
          giveaways.unshift(giveaway);
          return send(res, 200, { ok: true, giveaway: giveawayView(giveaway) });
        }
        if (c && d === "end" && method === "POST") {
          const giveaway = giveaways.find((entry) => entry.id === c);
          if (!giveaway) return send(res, 400, { ok: false, error: "That giveaway no longer exists." });
          if (giveaway.status !== "active") return send(res, 400, { ok: false, error: "That giveaway has already ended." });
          giveaway.status = "ended";
          const count = Math.min(giveaway.winners, Math.max(0, giveaway.entries));
          giveaway.winnerIds = Array.from({ length: count }, (_, index) => `mock-user-${index + 101}`);
          return send(res, 200, { ok: true, giveaway: giveawayView(giveaway), winners: giveaway.winnerIds });
        }
      }
      if (b === "health") {
        if (c === "fix" && method === "POST") return send(res, 200, { ok: true, message: "Role moved.", report: { status: "warn", checks } });
        return send(res, 200, { ok: true, report: { status: "warn", checks } });
      }
      if (b === "setup") {
        if (!c && method === "GET") return send(res, 200, { ok: true, layouts: setupLayouts, styles: setupStyles, job: setupJob, running: setupJob?.status === "running" });
        const layout = setupLayouts.find((entry) => entry.id === body.layout) ?? setupLayouts[0];
        const style = setupStyles.find((entry) => entry.id === body.style) ?? setupStyles[0];
        if (c === "preview" && method === "POST") {
          return send(res, 200, {
            ok: true,
            preview: {
              layout: layout.label,
              style: style.label,
              adds: { roles: layout.id === "keep" ? 0 : 6, categories: layout.id === "keep" ? 0 : 3, channels: layout.id === "keep" ? 0 : 12 },
              changes: style.id === "keep" ? [] : [{ path: "economy.killRewardPlayer", label: "Coins per player kill", from: 50, to: 150, text: "Coins per player kill: 50 to 150" }],
            },
          });
        }
        if (c === "apply" && method === "POST") {
          setupJob = { status: "running", startedAt: Date.now(), done: [], problems: [] };
          setTimeout(() => {
            setupJob = { status: "done", startedAt: setupJob.startedAt, done: ["Added 6 roles, 3 categories and 12 channels.", `Changed settings for ${style.label}.`], problems: [] };
          }, 900);
          return send(res, 200, { ok: true, job: setupJob });
        }
      }
      if (b === "plan") {
        if (!c && method === "GET") return send(res, 200, { ok: true, plan, trial: plan.trial ? { startedAt: Date.now() - 1000, endsAt: plan.expiresAt } : null });
        if (c === "trial" && method === "POST") {
          const tier = body.tier === "max" ? "max" : body.tier === "pro" ? "pro" : null;
          if (!tier) return send(res, 400, { ok: false, error: "Choose Pro or Max for the trial." });
          if (!body.actorId) return send(res, 400, { ok: false, error: "A Discord account is required to start a trial." });
          if (plan.id !== "basic" || plan.trial) return send(res, 400, { ok: false, error: "This server has already used its 30-day trial." });
          plan = { id: tier, label: tier === "max" ? "Max" : "Pro", source: "trial", trial: true, expiresAt: Date.now() + 30 * 86400000, limits: tier === "max" ? { discordServers: 1, rconServers: 1 } : { discordServers: 1, rconServers: 1 } };
          return send(res, 200, { ok: true, plan });
        }
      }
      if (b === "killfeed" && c === "test" && method === "POST") {
        if (!String(body.layout || "").trim()) return send(res, 400, { ok: false, error: "The killfeed template is empty." });
        return send(res, 200, { ok: true, message: "Test kill sent to #general.", channelId: "ch-general", messageId: "msg_test" });
      }
      if (b === "config") {
        if (!c && method === "GET") return send(res, 200, { ok: true, sections: config.sections });
        if (c && method === "PUT") {
          let saved = 0;
          for (const [path, value] of Object.entries(body.values ?? {})) {
            const field = config.sections.flatMap((section) => section.fields).find((entry) => entry.path === path);
            if (!field) continue;
            field.value = value;
            saved += 1;
          }
          return send(res, 200, { ok: true, saved });
        }
      }
      if (b === "shop") {
        if (!c && method === "GET") return send(res, 200, { ok: true, ...shop, products: shop.products.map(productView) });
        if (c === "toggle" && method === "POST") {
          shop.enabled = Boolean(body.enabled);
          return send(res, 200, { ok: true, enabled: shop.enabled });
        }
        if (c === "catalog" && method === "GET") {
          const q = String(url.searchParams.get("q") || "").toLowerCase();
          const items = q ? catalog.filter((item) => item.name.toLowerCase().includes(q) || item.shortname.includes(q)) : catalog;
          return send(res, 200, { ok: true, game: "rust", label: "Rust", currency: shop.currency, categories: [], items: items.map((i) => ({ ...i, image: null })) });
        }
        if (c === "products" && method === "POST") {
          if (body.shortname) {
            const item = catalog.find((i) => i.shortname === body.shortname);
            if (!item) return send(res, 400, { ok: false, error: "Pick an item from the list." });
            if (shop.products.some((x) => x.shortname === item.shortname)) return send(res, 400, { ok: false, error: "That item is already in your shop." });
            const product = { id: item.shortname, name: item.name, description: "", category: item.category, price: Number(body.price) || item.price, quantity: 1, stock: null, coins: 0, limitPerMember: 0, limitWindowHours: 24, gameItem: true, shortname: item.shortname, stackSize: null, image: null };
            shop.products.push(product);
            return send(res, 200, { ok: true, product: productView(product) });
          }
          const product = {
            id: `prod_${nextId++}`, name: String(body.name || "Product"), description: String(body.description || ""), category: String(body.category || "General"),
            price: Number(body.price) || 0, quantity: Number(body.quantity) || 1, stock: body.stock === null ? null : Number(body.stock) || 0,
            coins: 0, limitPerMember: Number(body.limitPerMember) || 0, limitWindowHours: Number(body.limitWindowHours) || 24,
            gameItem: false, shortname: null, stackSize: null, image: null,
          };
          shop.products.push(product);
          return send(res, 200, { ok: true, product: productView(product) });
        }
        if (c === "products" && d) {
          const index = shop.products.findIndex((x) => String(x.id) === d);
          if (index === -1) return send(res, 400, { ok: false, error: "That product no longer exists." });
          if (method === "PATCH") {
            shop.products[index] = { ...shop.products[index], ...body };
            return send(res, 200, { ok: true, product: productView(shop.products[index]) });
          }
          if (method === "DELETE") {
            shop.products.splice(index, 1);
            return send(res, 200, { ok: true, removed: d });
          }
        }
        if (c === "stock" && method === "GET") return send(res, 200, { ok: true, events: [] });
      }
      if (b === "links") {
        if (!c && method === "POST") {
          if (!/^\d{17,20}$/.test(String(body.userId || ""))) return send(res, 400, { ok: false, error: "A Discord user is required." });
          if (!String(body.gamertag || "").trim()) return send(res, 400, { ok: false, error: "Enter the exact Xbox gamertag or PSN online ID." });
          const attempt = {
            platform: body.platform === "playstation" ? "playstation" : "xbox",
            gamertag: String(body.gamertag).trim(),
            stage: "emote",
            emote: "Hello",
            startedAt: Date.now(),
            expiresAt: Date.now() + 10 * 60 * 1000,
          };
          linkAttempts.set(body.userId, attempt);
          return send(res, 200, { ok: true, attempt });
        }
        if (c && method === "GET") {
          const link = links.get(c);
          if (link) return send(res, 200, { ok: true, attempt: null, link });
          const attempt = linkAttempts.get(c);
          if (!attempt) return send(res, 200, { ok: true, attempt: null, link: null });
          if (Date.now() - attempt.startedAt > 12_000) {
            const linked = { platform: attempt.platform, gamertag: attempt.gamertag, verifiedAt: Date.now() };
            links.set(c, linked);
            linkAttempts.delete(c);
            return send(res, 200, { ok: true, attempt: null, link: linked });
          }
          if (Date.now() - attempt.startedAt > 6000) attempt.stage = "koba";
          return send(res, 200, { ok: true, attempt, link: null });
        }
        if (c && method === "DELETE") {
          linkAttempts.delete(c);
          return send(res, 200, { ok: true, cancelled: true });
        }
      }
      if (b === "wipes") {
        if (!c && method === "GET") return send(res, 200, { ok: true, timezone: wipes.timezone, types: wipes.types, servers: wipes.servers, profiles: wipes.profiles });
        if (!c && method === "POST") {
          const server = wipes.servers.find((s) => s.id === body.serverId) || wipes.servers[0];
          const profile = {
            id: `wp${nextId++}`, name: String(body.name || "New wipe"), serverId: server.id, serverLabel: server.label,
            type: body.type === "full" ? "full" : "bp", typeLabel: body.type === "full" ? "Full wipe" : "Blueprint wipe",
            intervalHours: Number(body.intervalHours) || 720, nextWipeAt: Date.now() + (Number(body.intervalHours) || 720) * HOUR,
            nextWipeLocal: "2026-12-01T19:00", minutesLeft: Number(body.intervalHours) * 60,
            countdowns: [60, 30, 10], messages: {}, announceInGame: true, autoRestart: true, restartCommand: "restart", restartDelay: 30,
            map: null, channelId: null, status: "scheduled", lastWipeAt: null,
          };
          wipes.profiles.push(profile);
          return send(res, 200, { ok: true, profile });
        }
        if (c && method === "POST" && d === "run") {
          if (body.confirm !== true) return send(res, 400, { ok: false, error: "Confirm that you want to run this wipe now." });
          const profile = wipes.profiles.find((x) => x.id === c);
          if (!profile) return send(res, 400, { ok: false, error: "That wipe profile no longer exists." });
          return send(res, 200, { ok: true, ran: profile.name, commands: 9, awaitingOnline: false, errors: [] });
        }
        if (c && method === "PATCH") {
          const profile = wipes.profiles.find((x) => x.id === c);
          if (!profile) return send(res, 400, { ok: false, error: "That wipe profile no longer exists." });
          Object.assign(profile, {
            name: body.name ?? profile.name,
            type: body.type ?? profile.type,
            typeLabel: (body.type ?? profile.type) === "full" ? "Full wipe" : "Blueprint wipe",
            intervalHours: body.intervalHours ?? profile.intervalHours,
            announceInGame: body.announceInGame ?? profile.announceInGame,
            autoRestart: body.autoRestart ?? profile.autoRestart,
            restartCommand: body.restartCommand ?? profile.restartCommand,
            restartDelay: body.restartDelay ?? profile.restartDelay,
            countdowns: body.countdowns ? String(body.countdowns).split(",").map(Number).filter(Boolean) : profile.countdowns,
            nextWipeLocal: body.datetime ?? profile.nextWipeLocal,
            status: (body.autoRestart ?? profile.autoRestart) ? "scheduled" : "restart-off",
          });
          return send(res, 200, { ok: true, profile });
        }
        if (c && method === "DELETE") {
          const index = wipes.profiles.findIndex((x) => x.id === c);
          if (index === -1) return send(res, 400, { ok: false, error: "That wipe profile no longer exists." });
          wipes.profiles.splice(index, 1);
          return send(res, 200, { ok: true, removed: c });
        }
      }
    }

    if (kind === "players" && a) {
      if (b === "daily") return send(res, 200, { ok: true, claimed: true, amount: 250, streak: 4, nextAt: Date.now() + 86400000 });
      return send(res, 200, {
        ok: true,
        kobaId: a,
        servers: [
          {
            guildId: GUILD,
            guildName: "KOBA Official",
            gamertag: "VexedRaccoon",
            platform: "PS5",
            wallet: 18420,
            bank: 4500,
            level: 37,
            prestige: 1,
            streak: 4,
            streakEnabled: true,
            canClaim: true,
            nextClaimAt: null,
            kd: 1.84,
            playtimeHours: 81.5,
            battlePass: { tier: 12, tiers: 20, premium: true, xp: 3200, xpPerTier: 1500, unclaimed: 2 },
          },
        ],
      });
    }
    return send(res, 404, { ok: false, error: "Not found." });
  })
  .listen(Number(process.env.PORT) || 8791, "127.0.0.1", () => console.log(`mock bridge on ${Number(process.env.PORT) || 8791}`));
