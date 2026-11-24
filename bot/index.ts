// KOBA Discord bot.
//
// Reads state from, and writes actions to, the dashboard's local API so both
// surfaces stay in sync. Run from the repo root with `npm run bot`, or from
// this folder with `npm start`.

import { Client, EmbedBuilder, Events, GatewayIntentBits, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));

// ── env ────────────────────────────────────────────────────────────────────
function loadEnv(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const value = match[2].replace(/^["']|["']$/g, "");
    if (!process.env[match[1]]) process.env[match[1]] = value;
  }
}
loadEnv(join(HERE, ".env"));
loadEnv(join(HERE, "..", ".env"));

const API = (process.env.API_BASE || "http://localhost:8787").replace(/\/$/, "");
const DRY_RUN = ["1", "true", "yes"].includes(String(process.env.DRY_RUN ?? "").toLowerCase());
const TOKEN = process.env.DISCORD_TOKEN ?? "";
const CLIENT_ID = process.env.CLIENT_ID ?? "";
const GUILD_ID = process.env.GUILD_ID ?? "";
const KILLFEED_CHANNEL = process.env.KILLFEED_CHANNEL ?? "";

if (!DRY_RUN && (!TOKEN || !CLIENT_ID)) {
  console.error("Missing DISCORD_TOKEN / CLIENT_ID. Copy bot/.env.example to bot/.env and fill them in.");
  console.error("Tip: run with DRY_RUN=1 to test the API connection without Discord.");
  process.exit(1);
}

// ── api ────────────────────────────────────────────────────────────────────
async function getState(): Promise<any> {
  const res = await fetch(`${API}/api/state`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Dashboard API returned ${res.status}`);
  return res.json();
}

async function sendAction(type: string, payload: Record<string, unknown> = {}) {
  const res = await fetch(`${API}/api/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, ...payload }),
  });
  return res.json();
}

async function heartbeat(tag: string) {
  try {
    const res = await fetch(`${API}/api/bot/heartbeat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag, secret: process.env.BOT_HEARTBEAT_SECRET ?? "" }),
    });
    if (!res.ok) console.warn(`[bot] heartbeat rejected (${res.status}) — check BOT_HEARTBEAT_SECRET`);
  } catch {
    console.warn(`[bot] heartbeat failed – is the dashboard running at ${API}?`);
  }
}

const fmt = (n: number) => Number(n || 0).toLocaleString("en-US");
const countdown = (ts: number) => {
  const diff = Math.max(0, ts - Date.now());
  const d = Math.floor(diff / 86_400_000);
  const h = Math.floor((diff % 86_400_000) / 3_600_000);
  return d > 0 ? `${d}d ${h}h` : `${h}h`;
};

function findPlayer(state: any, name: string) {
  const needle = name.trim().toLowerCase();
  return state.players.find((p: any) => p.gamertag.toLowerCase() === needle) ?? state.players.find((p: any) => p.gamertag.toLowerCase().includes(needle));
}

function baseEmbed(state: any) {
  return new EmbedBuilder().setColor(0xff6a1f).setFooter({ text: `${state.server.name} · ${state.server.platform}` }).setTimestamp();
}

function statusEmbed(state: any) {
  const live = state.events.filter((e: any) => e.state === "live");
  return baseEmbed(state)
    .setTitle(state.server.name)
    .setDescription(`**${state.derived.online}/${state.server.maxPlayers}** online · tick ${state.server.tick} · wipe in **${countdown(state.server.wipeAt)}**`)
    .addFields(
      { name: "Map", value: state.server.map, inline: true },
      { name: "Economy", value: `${fmt(state.derived.coinsInPlay)} coins · ×${state.economy.boost} boost`, inline: true },
      { name: "Events", value: live.length ? live.map((e: any) => e.name).join(", ") : "none live", inline: true },
    );
}

function playerEmbed(state: any, player: any) {
  return baseEmbed(state)
    .setTitle(`${player.gamertag}${player.vip ? " · VIP" : ""}`)
    .setDescription(`${player.online ? "🟢 Online" : "⚫ Offline"} · ${player.platform} · ${player.team}`)
    .addFields(
      { name: "Kills", value: fmt(player.kills), inline: true },
      { name: "Deaths", value: fmt(player.deaths), inline: true },
      { name: "K/D", value: (player.kills / Math.max(1, player.deaths)).toFixed(2), inline: true },
      { name: "Coins", value: fmt(player.coins), inline: true },
      { name: "Bank", value: fmt(player.bank), inline: true },
      { name: "XP", value: fmt(player.xp), inline: true },
      { name: "Playtime", value: `${Math.floor(player.playtime / 60)}h`, inline: true },
      { name: "Auth", value: ["player", "moderator", "owner"][player.auth] ?? "player", inline: true },
      { name: "Scientist kills", value: fmt(player.scientistKills), inline: true },
    );
}

// ── commands ───────────────────────────────────────────────────────────────
const commands = [
  new SlashCommandBuilder().setName("server").setDescription("Server status, wipe countdown and player count"),
  new SlashCommandBuilder().setName("players").setDescription("Who is online right now"),
  new SlashCommandBuilder()
    .setName("stats")
    .setDescription("Stats for a player")
    .addStringOption((o) => o.setName("gamertag").setDescription("Rust gamertag").setRequired(true)),
  new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Top 10 players")
    .addStringOption((o) =>
      o
        .setName("stat")
        .setDescription("Ranking stat")
        .addChoices(
          { name: "Kills", value: "kills" },
          { name: "Coins", value: "coins" },
          { name: "XP", value: "xp" },
          { name: "Bank", value: "bank" },
        ),
    ),
  new SlashCommandBuilder().setName("killfeed").setDescription("Last 5 PvP kills"),
  new SlashCommandBuilder()
    .setName("bounty")
    .setDescription("Place a coin bounty on a player")
    .addStringOption((o) => o.setName("gamertag").setDescription("Target gamertag").setRequired(true))
    .addIntegerOption((o) => o.setName("coins").setDescription("Bounty amount").setRequired(true).setMinValue(100)),
  new SlashCommandBuilder()
    .setName("give")
    .setDescription("Adjust a player's coin balance (moderator)")
    .addStringOption((o) => o.setName("gamertag").setDescription("Target gamertag").setRequired(true))
    .addIntegerOption((o) => o.setName("coins").setDescription("Amount, negative to remove").setRequired(true)),
  new SlashCommandBuilder()
    .setName("kit")
    .setDescription("Grant a kit to a player (moderator)")
    .addStringOption((o) => o.setName("gamertag").setDescription("Target gamertag").setRequired(true))
    .addStringOption((o) => o.setName("kit").setDescription("Kit name").setRequired(true)),
  new SlashCommandBuilder()
    .setName("event")
    .setDescription("Start or stop an automated event (moderator)")
    .addStringOption((o) =>
      o.setName("action").setDescription("start or stop").setRequired(true).addChoices({ name: "Start", value: "start" }, { name: "Stop", value: "stop" }),
    )
    .addStringOption((o) => o.setName("name").setDescription("Event name").setRequired(true)),
  new SlashCommandBuilder()
    .setName("say")
    .setDescription("Broadcast a message in-game (owner)")
    .addStringOption((o) => o.setName("message").setDescription("Message").setRequired(true)),
].map((c) => c.toJSON());

function isMod(interaction: any) {
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
}

async function handleCommand(interaction: any) {
  const name = interaction.commandName;
  const state = await getState();

  if (name === "server") {
    return interaction.reply({ embeds: [statusEmbed(state)] });
  }

  if (name === "players") {
    const online = state.players.filter((p: any) => p.online);
    const body = online.length
      ? online.map((p: any) => `**${p.gamertag}** · ${["player", "mod", "owner"][p.auth]} · ${p.team}`).join("\n")
      : "Nobody is online right now.";
    return interaction.reply({ embeds: [baseEmbed(state).setTitle(`Online players · ${online.length}`).setDescription(body)] });
  }

  if (name === "stats") {
    const player = findPlayer(state, interaction.options.getString("gamertag", true));
    if (!player) return interaction.reply({ content: "No player matches that gamertag.", ephemeral: true });
    return interaction.reply({ embeds: [playerEmbed(state, player)] });
  }

  if (name === "leaderboard") {
    const stat = interaction.options.getString("stat") ?? "kills";
    const top = [...state.players].sort((a: any, b: any) => b[stat] - a[stat]).slice(0, 10);
    const body = top.map((p: any, i: number) => `**${i + 1}.** ${p.gamertag} — ${fmt(p[stat])}`).join("\n");
    return interaction.reply({ embeds: [baseEmbed(state).setTitle(`Leaderboard · ${stat}`).setDescription(body)] });
  }

  if (name === "killfeed") {
    const lines = state.kills
      .slice(0, 5)
      .map((k: any) => `**${k.killer}** → ${k.victim} · ${k.weapon} · ${k.distance}m${k.headshot ? " · HS" : ""}`)
      .join("\n");
    return interaction.reply({ embeds: [baseEmbed(state).setTitle("Recent kills").setDescription(lines || "No kills yet.")] });
  }

  if (name === "bounty") {
    const player = findPlayer(state, interaction.options.getString("gamertag", true));
    if (!player) return interaction.reply({ content: "No player matches that gamertag.", ephemeral: true });
    const coins = interaction.options.getInteger("coins", true);
    const result = await sendAction("bounty", { playerId: player.id, amount: coins, placedBy: interaction.user.username });
    return interaction.reply({ content: result.message ?? "Bounty placed.", ephemeral: !result.ok });
  }

  if (name === "give" || name === "kit" || name === "event" || name === "say") {
    if (!isMod(interaction)) {
      return interaction.reply({ content: "You need the Manage Server permission for that.", ephemeral: true });
    }
  }

  if (name === "give") {
    const player = findPlayer(state, interaction.options.getString("gamertag", true));
    if (!player) return interaction.reply({ content: "No player matches that gamertag.", ephemeral: true });
    const result = await sendAction("giveCoins", { playerId: player.id, amount: interaction.options.getInteger("coins", true) });
    return interaction.reply({ content: result.message ?? "Coins adjusted.", ephemeral: !result.ok });
  }

  if (name === "kit") {
    const player = findPlayer(state, interaction.options.getString("gamertag", true));
    const kitName = interaction.options.getString("kit", true).toLowerCase();
    const kit = state.kits.find((k: any) => k.name.toLowerCase() === kitName) ?? state.kits.find((k: any) => k.name.toLowerCase().includes(kitName));
    if (!player) return interaction.reply({ content: "No player matches that gamertag.", ephemeral: true });
    if (!kit) return interaction.reply({ content: `Kit not found. Available: ${state.kits.map((k: any) => k.name).join(", ")}`, ephemeral: true });
    const result = await sendAction("giveKit", { playerId: player.id, kitId: kit.id });
    return interaction.reply({ content: result.message ?? "Kit granted.", ephemeral: !result.ok });
  }

  if (name === "event") {
    const action = interaction.options.getString("action", true);
    const query = interaction.options.getString("name", true).toLowerCase();
    const event = state.events.find((e: any) => e.name.toLowerCase().includes(query));
    if (!event) return interaction.reply({ content: `Event not found. Available: ${state.events.map((e: any) => e.name).join(", ")}`, ephemeral: true });
    const result = await sendAction(action === "start" ? "eventStart" : "eventStop", { eventId: event.id });
    return interaction.reply({ content: result.message ?? "Done.", ephemeral: !result.ok });
  }

  if (name === "say") {
    const message = interaction.options.getString("message", true).slice(0, 200);
    const result = await sendAction("console", { command: `say ${message}` });
    return interaction.reply({ content: result.message ?? "Broadcast sent.", ephemeral: !result.ok });
  }

  return interaction.reply({ content: "Unknown command.", ephemeral: true });
}

// ── kill feed ──────────────────────────────────────────────────────────────
let lastKillTs = Date.now();

async function pollKills(client?: Client) {
  let state: any;
  try {
    state = await getState();
  } catch {
    return;
  }
  const fresh = state.kills.filter((k: any) => k.ts > lastKillTs);
  if (fresh.length) lastKillTs = Math.max(...fresh.map((k: any) => k.ts));
  if (!fresh.length) return;

  console.log(`[bot] ${fresh.length} new kill(s)`);
  if (!client || !KILLFEED_CHANNEL) return;

  const channel = await client.channels.fetch(KILLFEED_CHANNEL).catch(() => null);
  if (!channel || !channel.isTextBased()) return;

  for (const kill of fresh.slice(0, 5).reverse()) {
    const embed = new EmbedBuilder()
      .setColor(0xff5353)
      .setTitle(kill.headshot ? "💀 Headshot kill" : "💀 Kill")
      .setDescription(`**${kill.killer}** eliminated **${kill.victim}**`)
      .addFields(
        { name: "Weapon", value: kill.weapon, inline: true },
        { name: "Distance", value: `${kill.distance}m`, inline: true },
      )
      .setTimestamp(kill.ts);
    await channel.send({ embeds: [embed] }).catch(() => {});
  }
}

// ── boot ───────────────────────────────────────────────────────────────────
if (DRY_RUN) {
  console.log("[bot] DRY_RUN enabled — no Discord connection, heartbeat only.");
  const state = await getState().catch(() => null);
  if (state) {
    console.log(`[bot] API ok · ${state.derived.online}/${state.server.maxPlayers} online · ${state.kits.length} kits · ${state.events.length} events`);
    console.log(`[bot] Commands: ${commands.map((c) => "/" + c.name).join(" ")}`);
  } else {
    console.error(`[bot] API unreachable at ${API} — start the dashboard first.`);
  }
  await heartbeat("dry-run");
  setInterval(() => heartbeat("dry-run"), 30_000);
  setInterval(() => pollKills(), 15_000);
} else {
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  client.once(Events.ClientReady, async (c) => {
    console.log(`[bot] logged in as ${c.user.tag}`);

    const payload = commands;
    try {
      if (GUILD_ID && c.guilds.cache.has(GUILD_ID)) {
        await c.guilds.cache.get(GUILD_ID)!.commands.set(payload);
        console.log(`[bot] registered ${payload.length} commands in guild ${GUILD_ID}`);
      } else {
        await c.application!.commands.set(payload);
        console.log(`[bot] registered ${payload.length} global commands (may take up to 1h to appear)`);
      }
    } catch (err) {
      console.error("[bot] command registration failed:", err);
    }

    await heartbeat(c.user.tag);
    setInterval(() => heartbeat(c.user.tag), 30_000);
    setInterval(() => pollKills(client), 15_000);
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    try {
      await handleCommand(interaction);
    } catch (err) {
      console.error(`[bot] /${interaction.commandName} failed:`, err);
      const reply = { content: "Something went wrong — check the bot console.", ephemeral: true };
      if (interaction.replied || interaction.deferred) await interaction.followUp(reply).catch(() => {});
      else await interaction.reply(reply).catch(() => {});
    }
  });

  client.login(TOKEN).catch((err) => {
    console.error("[bot] login failed:", err?.message ?? err);
    process.exit(1);
  });
}
