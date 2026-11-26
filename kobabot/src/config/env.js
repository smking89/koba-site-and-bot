import 'dotenv/config';

/**
 * Reads and validates process.env once at boot.
 * Everything the process needs is exposed here so no module reads env directly.
 */

function str(name, fallback = '') {
  const value = process.env[name];
  return value === undefined || value.trim() === '' ? fallback : value.trim();
}

function int(name, fallback) {
  const value = Number.parseInt(str(name, ''), 10);
  return Number.isFinite(value) ? value : fallback;
}

function bool(name, fallback = false) {
  const value = str(name, '').toLowerCase();
  if (value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value);
}

function list(name) {
  return str(name, '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export const env = Object.freeze({
  nodeEnv: str('NODE_ENV', 'development'),
  isProduction: str('NODE_ENV', 'development') === 'production',

  discord: Object.freeze({
    token: str('DISCORD_TOKEN'),
    clientId: str('DISCORD_CLIENT_ID'),
    devGuildId: str('DISCORD_DEV_GUILD_ID'),
    developerIds: list('DEVELOPER_IDS'),
    officialGuildId: str('OFFICIAL_GUILD_ID'),
    // Founder lifetime owners get this role in the official KOBA Discord.
    founderRoleId: str('FOUNDER_ROLE_ID'),
    developerLogChannelId: str('DEVELOPER_LOG_CHANNEL_ID'),
  }),

  databasePath: str('DATABASE_PATH', './data/kobabot.db'),

  // Public origin for links minted by the bot (giveaway portal, docs).
  dashboard: Object.freeze({
    publicUrl: str('DASHBOARD_PUBLIC_URL', 'http://localhost:4173').replace(/\/+$/, ''),
  }),

  // The public site, the channel that shows the KOBA links, and how the bot checks KOBAids.
  site: Object.freeze({
    url: str('SITE_URL', 'https://koba.games').replace(/\/+$/, ''),
    // Same machine as the site: the bot asks the site to confirm a KOBAid with this shared secret.
    apiUrl: str('SITE_API_URL', 'https://koba.games').replace(/\/+$/, ''),
    botApiSecret: str('BOT_API_SECRET'),
    linksChannelId: str('LINKS_CHANNEL_ID', '1568704941629907018'),
    discordInviteUrl: str('DISCORD_INVITE_URL'),
  }),

  // Used to encrypt WebRCON passwords at rest (AES-256-GCM). Without it, secrets are
  // stored with a `plain:` prefix and the boot log warns loudly.
  encryptionKey: str('BOT_ENCRYPTION_KEY'),

  // Discord application emoji ids for KOBA's own icons (src/ui/icons.js). Empty means words only.
  // An image link is not an id: `npm run app-icons -- --upload` turns links into ids.
  appIcons: Object.freeze(
    Object.fromEntries(
      ['koba', 'discord', 'xbox', 'playstation', 'steam', 'coin', 'gem', 'chest', 'rocket', 'crown', 'mine'].map((name) => {
        const id = str(`APP_ICON_${name.toUpperCase()}`);
        return [name, /^\d{17,20}$/.test(id) ? id : ''];
      }),
    ),
  ),

  logging: Object.freeze({
    level: str('LOG_LEVEL', 'info'),
  }),

  runtime: Object.freeze({
    commandTimeoutMs: int('COMMAND_TIMEOUT_MS', 15 * 60 * 1000),
    enableBackgroundJobs: bool('ENABLE_BACKGROUND_JOBS', true),
    // Private mode is the hard launch gate: only the official/dev guilds are
    // allowed to keep KOBAbot. Approval remains a separate, secondary check.
    privateMode: bool('KOBABOT_PRIVATE', true),
    // When true, guilds must be approved with /dev guild approve before use.
    enforceGuildApproval: bool('ENFORCE_GUILD_APPROVAL', false),
  }),

  rcon: Object.freeze({
    defaultHost: str('RCON_DEFAULT_HOST'),
    defaultPort: int('RCON_DEFAULT_PORT', 28016),
    reconnectMs: int('RCON_RECONNECT_MS', 15000),
    // Lets servers on the bot's own machine or network be added. Off: an owner could otherwise reach them through the bot.
    allowPrivate: bool('RCON_ALLOW_PRIVATE', false),
  }),


  branding: Object.freeze({
    // Public https image used as the embed footer icon. Empty means the hosted
    // KOBA mark (DEFAULT_BRAND_LOGO in branding.js). Upload the favicon as
    // the application icon in the Developer Portal to brand the bot avatar too.
    logoUrl: str('BRAND_LOGO_URL'),
    // Beta mode: every embed footer carries a green BETA tag. Set BETA_MODE=false to remove it.
    beta: bool('BETA_MODE', true),
    copyright: str('BRAND_COPYRIGHT', `© ${new Date().getFullYear()} KOBAbot. All rights reserved.`),
  }),

  economy: Object.freeze({
    playtimeIntervalMs: int('PLAYTIME_COIN_INTERVAL_MS', 600000),
    playtimeReward: int('PLAYTIME_COIN_REWARD', 25),
    nitroBoosterMultiplier: int('NITRO_BOOSTER_MULTIPLIER', 2),
    deathPenaltyPercent: int('DEATH_PENALTY_PERCENT', 10),
  }),
});

/** Fails fast with an actionable message instead of a stack trace deep in login. */
export function assertRuntimeEnv() {
  const missing = [];
  if (!env.discord.token) missing.push('DISCORD_TOKEN');
  if (!env.discord.clientId) missing.push('DISCORD_CLIENT_ID');

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        'Copy .env.example to .env and fill them in.',
    );
  }

  // Private mode leaves every server that is not listed. With none listed it would leave all of
  // them, so refuse to start instead.
  if (env.runtime.privateMode && !env.discord.officialGuildId && !env.discord.devGuildId) {
    throw new Error(
      'KOBABOT_PRIVATE is on (the default) but neither OFFICIAL_GUILD_ID nor DISCORD_DEV_GUILD_ID is set, ' +
        'so KOBAbot would leave every server. Set your server ID, or set KOBABOT_PRIVATE=false to run in any server.',
    );
  }

  const linked = Object.keys(env.appIcons).filter((name) => /^https?:/i.test(str(`APP_ICON_${name.toUpperCase()}`)));
  if (linked.length > 0) {
    console.warn(
      `[env] ${linked.length} APP_ICON_ value(s) are image links, so those icons show as words. ` +
        'Run `npm run app-icons -- --upload` and paste the ids it prints into .env.',
    );
  }

  if (env.discord.developerIds.length === 0) {
    // /dev is intentionally unusable without an explicit allowlist.
    console.warn('[env] DEVELOPER_IDS is empty - /dev commands will be inaccessible.');
  }
}
