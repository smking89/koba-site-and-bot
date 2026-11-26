import { CATEGORY_EMOJI } from './category-emojis.js';
import { PermissionFlagsBits } from 'discord.js';
import { LIBRARY_PRESETS } from './template-library.js';

/**
 * Predefined server layouts.
 *
 * These ship with the bot so an owner can build a complete Rust community
 * structure without hand-making every role and channel. They use the same
 * payload shape as captured templates, so applyGuildTemplate() treats them
 * exactly like a saved snapshot: additive, matched by name, never destructive.
 */

const bits = (...names) => names.reduce((acc, name) => acc | PermissionFlagsBits[name], 0n).toString();

const CHANNEL_TYPE = Object.freeze({ text: 0, voice: 2, announcement: 5, forum: 15 });

const ADMIN_PERMS = bits('Administrator');
const MOD_PERMS = bits('ModerateMembers', 'KickMembers', 'ManageMessages', 'ViewAuditLog');
const STAFF_PERMS = bits('ManageMessages', 'ModerateMembers');

const OWNER_PERMS = bits(
  'ManageGuild',
  'ManageRoles',
  'ManageChannels',
  'ManageMessages',
  'KickMembers',
  'BanMembers',
  'ModerateMembers',
  'ViewAuditLog',
  'ManageWebhooks',
  'MentionEveryone',
);
const NETWORK_ADMIN_PERMS = bits(
  'ManageGuild',
  'ManageRoles',
  'ManageChannels',
  'ManageMessages',
  'KickMembers',
  'BanMembers',
  'ModerateMembers',
  'ViewAuditLog',
  'ManageWebhooks',
);
const NETWORK_MOD_PERMS = bits('ModerateMembers', 'KickMembers', 'ManageMessages', 'ViewAuditLog');
const SUPPORT_PERMS = bits(
  'ManageMessages',
  'ModerateMembers',
  'ManageThreads',
  'CreatePublicThreads',
  'CreatePrivateThreads',
  'SendMessagesInThreads',
);

// These four roles belong to the official KOBAbot guild only. They are
// deliberately excluded from templates applied anywhere else.
export const OFFICIAL_STAFF_ROLES = Object.freeze([
  'KOBAbot Owner',
  'KOBAbot Administrator',
  'KOBAbot Moderator',
  'Support Team',
]);

// Assigned server staff roles are normal template roles and may be created in
// any community server alongside the premium, kit and community roles.
const STAFF_ROLES = Object.freeze([
  ...OFFICIAL_STAFF_ROLES,
  'Server Owner',
  'Server Admin',
  'Server Moderator',
]);

const VIEW_AND_TALK = bits(
  'ViewChannel',
  'SendMessages',
  'ReadMessageHistory',
  'AttachFiles',
  'EmbedLinks',
  'AddReactions',
);
const READ_ONLY = bits('ViewChannel', 'ReadMessageHistory');

/** Staff can post in announcement-style categories that are read-only for players. */
const READ_ONLY_CATEGORY_OVERWRITES = Object.freeze([
  Object.freeze({ type: 'role', name: '@everyone', allow: READ_ONLY, deny: bits('SendMessages') }),
  ...STAFF_ROLES.map((name) => Object.freeze({ type: 'role', name, allow: VIEW_AND_TALK, deny: '0' })),
]);

/** Hidden from players; visible to every staff tier. */
const STAFF_ONLY_OVERWRITES = Object.freeze([
  Object.freeze({ type: 'role', name: '@everyone', allow: '0', deny: bits('ViewChannel') }),
  ...STAFF_ROLES.map((name) => Object.freeze({ type: 'role', name, allow: VIEW_AND_TALK, deny: '0' })),
]);

const VIP_ONLY_OVERWRITES = Object.freeze([
  Object.freeze({ type: 'role', name: '@everyone', allow: '0', deny: bits('ViewChannel') }),
  ...STAFF_ROLES.map((name) => Object.freeze({ type: 'role', name, allow: VIEW_AND_TALK, deny: '0' })),
  Object.freeze({ type: 'role', name: 'VIP', allow: VIEW_AND_TALK, deny: '0' }),
  Object.freeze({ type: 'role', name: 'EliteKit44', allow: VIEW_AND_TALK, deny: '0' }),
]);

const PRO_ONLY_OVERWRITES = Object.freeze([
  Object.freeze({ type: 'role', name: '@everyone', allow: '0', deny: bits('ViewChannel') }),
  ...STAFF_ROLES.map((name) => Object.freeze({ type: 'role', name, allow: VIEW_AND_TALK, deny: '0' })),
  Object.freeze({ type: 'role', name: 'KOBA PRO', allow: VIEW_AND_TALK, deny: '0' }),
]);

const BUSINESS_OVERWRITES = Object.freeze([
  Object.freeze({ type: 'role', name: '@everyone', allow: '0', deny: bits('ViewChannel') }),
  ...STAFF_ROLES.map((name) => Object.freeze({ type: 'role', name, allow: VIEW_AND_TALK, deny: '0' })),
  Object.freeze({ type: 'role', name: 'Business', allow: VIEW_AND_TALK, deny: '0' }),
  Object.freeze({ type: 'role', name: 'Creator', allow: VIEW_AND_TALK, deny: '0' }),
]);

/** @everyone cannot see the staff category. */
const STAFF_CATEGORY_OVERWRITES = Object.freeze([
  Object.freeze({ type: 'role', name: '@everyone', allow: '0', deny: bits('ViewChannel') }),
]);

const role = (name, color, permissions = '0', extra = {}) => ({
  name,
  color: typeof color === 'string' ? Number.parseInt(color.replace('#', ''), 16) : color,
  hoist: false,
  mentionable: false,
  permissions,
  ...extra,
});

const text = (name, parentName, topic = undefined) => ({
  name,
  type: CHANNEL_TYPE.text,
  parentName,
  ...(topic ? { topic } : {}),
});

const announcement = (name, parentName, topic = undefined) => ({
  name,
  type: CHANNEL_TYPE.announcement,
  parentName,
  ...(topic ? { topic } : {}),
});

const voice = (name, parentName, userLimit = 0) => ({ name, type: CHANNEL_TYPE.voice, parentName, userLimit });

const category = (name, overwrites = []) => ({ name, overwrites });

/**
 * Every built-in layout must be usable on its own.
 *
 * The essentials layer fills in the core structure a community needs — not
 * just decorative extras — and reuses an existing equivalent by name pattern
 * so a template with `server-rules` does not also get a second `rules`
 * channel. It is applied to the hand-written presets and the library presets.
 */
const ESSENTIAL_ROLE_SPECS = Object.freeze([
  {
    key: 'admin',
    match: /\b(admin|administrator)s?\b/i,
    fallback: () => role('Admin', 0xe74c3c, NETWORK_ADMIN_PERMS, { hoist: true, mentionable: true }),
  },
  {
    key: 'moderator',
    match: /\b(moderator|mod)s?\b/i,
    fallback: () => role('Moderator', 0xe67e22, MOD_PERMS, { hoist: true }),
  },
  {
    key: 'staff',
    match: /\b(staff|support team|support|manager|producer)\b/i,
    fallback: () => role('Staff', 0x3498db, STAFF_PERMS, { hoist: true }),
  },
  { key: 'member', match: /\bmember\b/i, fallback: () => role('Member', 0x95a5a6) },
]);

const ESSENTIAL_STAFF_MATCH = /\b(owner|admin|administrator|moderator|mod|staff|support|manager|producer|stream team)\b/i;

const ESSENTIAL_CATEGORY_SPECS = Object.freeze([
  {
    key: 'information',
    match: /info|information|start|welcome|rules|announcement|official/i,
    fallback: () => category('Information'),
  },
  {
    key: 'community',
    match: /community|general|chat|lobby|talk/i,
    fallback: () => category('Community'),
  },
  {
    key: 'staff',
    match: /staff|moderation|management|team|operations/i,
    fallback: () => category('Staff', STAFF_CATEGORY_OVERWRITES),
  },
  {
    // Bot operations: the control panel.
    key: 'operations',
    match: /kobabot|control.panel|bot.operations|start.here/i,
    fallback: () => category('KOBAbot Operations'),
  },
]);

const ESSENTIAL_CHANNEL_SPECS = Object.freeze([
  {
    key: 'welcome',
    parent: 'information',
    types: [CHANNEL_TYPE.text],
    match: /welcome|start.here|introductions?/i,
    build: (parent) => text('welcome', parent, 'Welcome to the server — start here.'),
  },
  {
    key: 'rules',
    parent: 'information',
    types: [CHANNEL_TYPE.text],
    match: /rules|guidelines/i,
    build: (parent) => text('rules', parent, 'Community rules. Read before posting.'),
  },
  {
    key: 'announcements',
    parent: 'information',
    types: [CHANNEL_TYPE.text, CHANNEL_TYPE.announcement],
    match: /announcement|news|updates/i,
    build: (parent) => text('announcements', parent, 'Server news, wipes and events.'),
  },
  {
    key: 'general',
    parent: 'community',
    types: [CHANNEL_TYPE.text],
    match: /\b(general|talk)\b|main.chat|community.chat/i,
    build: (parent) => text('general', parent, 'General chat.'),
  },
  {
    key: 'support',
    parent: 'community',
    types: [CHANNEL_TYPE.text],
    match: /\b(support|tickets?)\b/i,
    build: (parent) => text('create-a-ticket', parent, 'Open a private support ticket with the buttons below.'),
  },
  {
    key: 'shop',
    parent: 'community',
    types: [CHANNEL_TYPE.text],
    match: /\b(shop|store)\b/i,
    build: (parent) => text('shop', parent, 'Buy items, kits and currency with /shop.'),
  },
  {
    key: 'lfg',
    parent: 'community',
    types: [CHANNEL_TYPE.text],
    match: /\b(lfg|looking.for.group|find.a.team|team.find)\b/i,
    build: (parent) => text('looking-for-group', parent, 'Find teammates and post local or global LFG listings.'),
  },
  {
    key: 'partners',
    parent: 'community',
    types: [CHANNEL_TYPE.text, CHANNEL_TYPE.announcement],
    match: /partner|partnership|collab/i,
    build: (parent) => text('partners', parent, 'Partnership announcements and cross-server partner updates.'),
  },
  {
    key: 'staff-chat',
    parent: 'staff',
    types: [CHANNEL_TYPE.text],
    match: /staff.chat|team.chat|management.chat|mod.chat|moderator.chat|admin.chat/i,
    build: (parent) => text('staff-chat', parent, 'Staff discussion.'),
  },
  {
    key: 'staff-logs',
    parent: 'staff',
    types: [CHANNEL_TYPE.text],
    // Singular names count too: a layout with #mod-log must not also get #staff-logs, which does the same job.
    match: /staff.logs?|mod.logs?|moderation.logs?|admin.logs?|network.logs?|bot.logs?|audit|security.logs?/i,
    build: (parent) => text('staff-logs', parent, 'Moderation and audit log.'),
  },
  {
    key: 'general-voice',
    parent: 'community',
    types: [CHANNEL_TYPE.voice],
    match: /general.(voice|vc)|community.voice/i,
    build: (parent) => voice('General VC', parent),
  },
  {
    key: 'staff-panel',
    parent: 'staff',
    types: [CHANNEL_TYPE.text],
    match: /kobabot.staff|staff.panel|admin.panel/i,
    build: (parent) => text('kobabot-staff', parent, 'Staff control panel — every admin tool in one place.'),
  },
  {
    key: 'panel',
    parent: 'operations',
    types: [CHANNEL_TYPE.text],
    match: /kobabot.panel|control.panel|bot.panel|panel/i,
    build: (parent) => ({
      ...text('kobabot-panel', parent, 'KOBAbot control panel — every action without a slash command.'),
      // Read-only for players; KOBAbot posts with its own permissions.
      overwrites: [{ type: 'role', name: '@everyone', allow: READ_ONLY, deny: bits('SendMessages') }],
    }),
  },
  // No separate welcome-leave channel: it did the same job as #welcome, and joins and leaves already go to the staff player-feed.
]);

/** Staff tiers every layout ships with, so staff channels always resolve. */
const ESSENTIAL_STAFF_ROLE_NAMES = Object.freeze(['Server Owner', 'Server Admin', 'Server Moderator']);

const staffRoleFallback = (name) => {
  if (name === 'Server Owner') return role('Server Owner', 0xf1c40f, OWNER_PERMS, { hoist: true, mentionable: true });
  if (name === 'Server Admin') return role('Server Admin', 0xe74c3c, NETWORK_ADMIN_PERMS, { hoist: true });
  return role('Server Moderator', 0xe67e22, MOD_PERMS, { hoist: true });
};

function addEssentials(template) {
  const payload = template?.payload ?? {};
  const roles = [...(payload.roles ?? [])];
  for (const spec of ESSENTIAL_ROLE_SPECS) {
    if (!roles.some((entry) => spec.match.test(String(entry.name ?? '')))) roles.push(spec.fallback());
  }

  // Staff tiers and kit access roles belong to every layout: staff channels
  // grant them access and the shop hands kits out through them.
  const exactNames = new Set(roles.map((entry) => String(entry.name ?? '').toLowerCase()));
  for (const name of ESSENTIAL_STAFF_ROLE_NAMES) {
    if (exactNames.has(name.toLowerCase())) continue;
    roles.push(staffRoleFallback(name));
    exactNames.add(name.toLowerCase());
  }
  for (const kitRole of KIT_ROLES) {
    if (exactNames.has(kitRole.name.toLowerCase())) continue;
    roles.push({ ...kitRole });
    exactNames.add(kitRole.name.toLowerCase());
  }

  const categories = [...(payload.categories ?? [])];
  const categoryNames = new Map();
  for (const spec of ESSENTIAL_CATEGORY_SPECS) {
    let match = categories.find((entry) => spec.match.test(String(entry.name ?? '')));
    if (!match) {
      match = spec.fallback();
      categories.push(match);
    }
    if (spec.key === 'staff') {
      // Staff channels must be visible to the roles this template creates.
      const overwrites = [...(match.overwrites ?? [])];
      const covered = new Set(overwrites.map((entry) => String(entry.name ?? '').toLowerCase()));
      for (const roleEntry of roles) {
        const name = String(roleEntry.name ?? '');
        if (!name || covered.has(name.toLowerCase()) || !ESSENTIAL_STAFF_MATCH.test(name)) continue;
        overwrites.push({ type: 'role', name, allow: VIEW_AND_TALK, deny: '0' });
        covered.add(name.toLowerCase());
      }
      const index = categories.indexOf(match);
      match = { ...match, overwrites };
      if (index >= 0) categories[index] = match;
    }
    categoryNames.set(spec.key, match.name);
  }

  // Players' categories first: the locked staff category always sits at the bottom of the sidebar.
  const staffAt = categories.findIndex((entry) => String(entry.name) === categoryNames.get('staff'));
  if (staffAt >= 0 && staffAt < categories.length - 1) categories.push(categories.splice(staffAt, 1)[0]);

  // The bot's own operations category belongs directly under information, not
  // at the bottom of the sidebar.
  const infoAt = categories.findIndex((entry) => String(entry.name) === categoryNames.get('information'));
  const opsAt = categories.findIndex((entry) => String(entry.name) === categoryNames.get('operations'));
  if (infoAt >= 0 && opsAt > infoAt + 1) categories.splice(infoAt + 1, 0, categories.splice(opsAt, 1)[0]);

  const channels = [...(payload.channels ?? [])];
  const channelNames = new Map();
  for (const spec of ESSENTIAL_CHANNEL_SPECS) {
    const existing = channels.find(
      (entry) => spec.types.includes(entry.type) && spec.match.test(String(entry.name ?? '')),
    );
    if (existing) {
      channelNames.set(spec.key, existing.name);
      continue;
    }
    const channel = spec.build(categoryNames.get(spec.parent));
    channels.push(channel);
    channelNames.set(spec.key, channel.name);
  }

  const panels = [...(payload.panels ?? [])];
  const panelTypes = new Set(
    panels.map((entry) => (String(entry?.type ?? '').toLowerCase() === 'tickets' ? 'support' : String(entry?.type ?? '').toLowerCase())),
  );
  for (const type of ['support', 'shop', 'hub', 'staff-hub']) {
    if (panelTypes.has(type)) continue;
    // Two master panels, two homes: players get the control-panel channel,
    // staff get the staff panel channel.
    const channelName =
      type === 'hub'
        ? channelNames.get('panel') ?? channelNames.get('general')
        : type === 'staff-hub'
          ? channelNames.get('staff-panel') ?? channelNames.get('staff-chat')
          : channelNames.get(type);
    if (!channelName) continue;
    panels.push({ type, channelName });
    panelTypes.add(type);
  }

  const staffRoles = new Set(payload.staffRoles ?? []);
  for (const entry of roles) {
    if (ESSENTIAL_STAFF_MATCH.test(String(entry.name ?? ''))) staffRoles.add(entry.name);
  }

  return {
    ...template,
    payload: { ...payload, roles, categories, channels, panels, staffRoles: [...staffRoles] },
  };
}

function preset({ id, name, description, roles, categories, channels, kits = [], staffRoles = [], panels = [] }) {
  return {
    id: `preset:${id}`,
    name,
    description,
    payload: { version: 1, capturedAt: null, guildName: null, roles, categories, channels, kits, staffRoles, panels },
  };
}

/** Kit access roles; names and hex values are the server's canonical set. */
const KIT_ROLE_COLORS = Object.freeze({
  FreeKit: '#2ECC71',
  FreeKit2: '#27AE60',
  EliteKit1: '#B22222',
  EliteKit2: '#228B22',
  EliteKit3: '#4169E1',
  EliteKit4: '#FF00FF',
  EliteKit5: '#00FF7F',
  EliteKit6: '#FFA500',
  EliteKit7: '#8B0000',
  EliteKit8: '#00FF00',
  EliteKit9: '#0000FF',
  EliteKit10: '#FF69B4',
  EliteKit11: '#A52A2A',
  EliteKit12: '#00FFFF',
  EliteKit13: '#FF4500',
  EliteKit14: '#6A5ACD',
  EliteKit15: '#FFFF00',
  EliteKit16: '#2E8B57',
  EliteKit17: '#8B008B',
  EliteKit18: '#20B2AA',
  EliteKit19: '#D2691E',
  EliteKit20: '#F08080',
  EliteKit21: '#4682B4',
  EliteKit22: '#EE82EE',
  EliteKit23: '#DC143C',
  EliteKit24: '#008080',
  EliteKit25: '#DA70D6',
  EliteKit26: '#7FFF00',
  EliteKit27: '#FF8C00',
  EliteKit28: '#9932CC',
  EliteKit29: '#3CB371',
  EliteKit30: '#6495ED',
  EliteKit31: '#FF1493',
  EliteKit32: '#CD5C5C',
  EliteKit33: '#40E0D0',
  EliteKit34: '#BA55D3',
  EliteKit35: '#ADFF2F',
  EliteKit36: '#1E90FF',
  EliteKit37: '#FF6347',
  EliteKit38: '#8A2BE2',
  EliteKit39: '#7CFC00',
  EliteKit40: '#00CED1',
  EliteKit41: '#FF7F50',
  EliteKit42: '#9370DB',
  EliteKit43: '#32CD32',
  EliteKit44: '#00BFFF',
});

const KIT_ROLES = Object.freeze(
  Object.entries(KIT_ROLE_COLORS).map(([name, color]) => role(name, color)),
);

export const KIT_ROLE_NAMES = Object.freeze(Object.keys(KIT_ROLE_COLORS));
export const STAFF_ROLE_NAMES = STAFF_ROLES;

/**
 * Template modules: small, combinable categories.
 *
 * Every built-in server layout is a list of these modules, and the templates panel lets an owner combine any of them.
 * Players' categories come first (start here, the server, shop, casino, community); every staff-only channel lives in the
 * one locked staff category at the bottom, never inside a player category.
 */
const FORUM_OPEN = Object.freeze([
  Object.freeze({
    type: 'role',
    name: '@everyone',
    allow: bits('ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AddReactions', 'CreatePublicThreads', 'SendMessagesInThreads'),
    deny: '0',
  }),
]);
const forum = (name, parentName, topic) => ({ name, type: CHANNEL_TYPE.forum, parentName, topic, overwrites: FORUM_OPEN });
const READ_ONLY_FOR_PLAYERS = Object.freeze([Object.freeze({ type: 'role', name: '@everyone', allow: READ_ONLY, deny: bits('SendMessages') })]);

const MODULE_ORDER = Object.freeze(['start', 'server', 'shop', 'casino', 'community', 'clans', 'support', 'vip', 'global', 'voice', 'staff']);

export const TEMPLATE_MODULES = Object.freeze({
  start: {
    label: 'Start here',
    description: 'Welcome, rules, announcements, account linking and the KOBAbot panel.',
    category: () => category('start-here', READ_ONLY_CATEGORY_OVERWRITES),
    channels: (c) => [
      text('welcome', c, 'Welcome to the server. Start here.'),
      text('rules', c, 'Community rules. Read before posting.'),
      announcement('announcements', c, 'Server news, wipes and events.'),
      text('link-account', c, 'Link your gamertag to KOBAbot with /link.'),
      { ...text('kobabot-panel', c, 'Every KOBAbot action without a slash command.'), overwrites: READ_ONLY_FOR_PLAYERS },
    ],
    panels: [{ type: 'hub', channelName: 'kobabot-panel' }],
  },
  server: {
    label: 'Server',
    description: 'Server info, wipe schedule, regional and guild killfeeds, raid alerts, queue and leaderboard.',
    category: () => category('server'),
    channels: (c) => [
      text('server-info', c, 'Connection details and server settings.'),
      text('wipe-schedule', c, 'Upcoming wipes and map changes.'),
      text('regional-killfeed', c, 'Killfeed threads grouped by each player’s current region.'),
      text('killfeed', c, 'Killfeed for the Rust server in this Discord the player is actually playing on.'),
      text('raid-alerts', c, 'Raid alerts for linked players.'),
      text('players-queue', c, 'Live player count and queue.'),
      text('leaderboard', c, 'Player rankings.'),
    ],
  },
  shop: {
    label: 'Shop & kits',
    description: 'The server shop, kit claims and rewards.',
    category: () => category('shop-and-kits'),
    channels: (c) => [
      text('shop', c, 'Buy items, kits and currency with /shop.'),
      text('kit-claims', c, 'Claim kits and rewards.'),
      text('rewards', c, 'Playtime rewards and daily streaks.'),
    ],
    panels: [{ type: 'shop', channelName: 'shop' }],
  },
  casino: {
    label: 'Casino',
    description: 'The casino, jackpot and casino leaderboard.',
    category: () => category('casino'),
    channels: (c) => [
      text('casino', c, 'Play the casino games with /play.'),
      text('jackpot', c, 'The progressive jackpot and raffle.'),
      text('casino-leaderboard', c, 'Biggest wins and top players.'),
    ],
  },
  community: {
    label: 'Community',
    description: 'General chat, looking for group, clips and a suggestions forum.',
    category: () => category('community'),
    channels: (c) => [
      text('general', c, 'General chat.'),
      text('looking-for-group', c, 'Find teammates with /lfg.'),
      text('clips', c, 'Share your best plays.'),
      forum('suggestions', c, 'Suggest ideas for the server and community. One idea per post.'),
    ],
  },
  clans: {
    label: 'Clans',
    description: 'Clan recruitment, wars and team logs.',
    category: () => category('clans'),
    channels: (c) => [
      text('clan-recruitment', c, 'Clans recruiting players.'),
      text('wars', c, 'Clan wars and matchups.'),
      text('team-logs', c, 'Clan and team activity.'),
    ],
  },
  support: {
    label: 'Support',
    description: 'Private support tickets and an FAQ.',
    category: () => category('support'),
    channels: (c) => [text('create-a-ticket', c, 'Open a private support ticket with the buttons below.'), text('faq', c, 'Answers to common questions.')],
    panels: [{ type: 'support', channelName: 'create-a-ticket' }],
  },
  vip: {
    label: 'VIP lounge',
    description: 'Chat and kits for VIP members only.',
    category: () => category('vip-lounge', VIP_ONLY_OVERWRITES),
    channels: (c) => [text('vip-chat', c, 'VIP members only.'), text('vip-kits', c, 'VIP kit claims.')],
    roles: () => [role('VIP', '#00FFFF')],
  },
  global: {
    label: 'Global status',
    description: 'Network-wide killfeed and player queue.',
    category: () => category('global-status', READ_ONLY_CATEGORY_OVERWRITES),
    channels: (c) => [text('global-killfeed', c, 'Killfeed from every connected server.'), text('global-players-queue', c, 'Players and queues across the network.')],
  },
  voice: {
    label: 'Voice',
    description: 'General, raid and chill voice channels.',
    category: () => category('voice'),
    channels: (c) => [voice('General VC', c), voice('Raid VC', c), voice('Chill VC', c)],
  },
  staff: {
    label: 'Staff (locked)',
    description: 'Every staff-only channel, hidden from players. Always added last.',
    category: () => category('staff', STAFF_CATEGORY_OVERWRITES),
    channels: (c) => [
      text('staff-chat', c, 'Staff discussion.'),
      text('staff-panel', c, 'Staff control panel: every admin tool in one place.'),
      // One staff log: #staff-logs and #mod-log received the same feed.
      text('mod-log', c, 'Moderation and audit log: warnings, mutes, kicks and bans.'),
      text('player-feed', c, 'Live player activity.'),
      text('zorp-feed', c, 'Offline raid protection activity.'),
      text('admin-feed', c, 'Administrative events and RCON overrides.'),
      voice('Staff VC', c),
    ],
    panels: [{ type: 'staff-hub', channelName: 'staff-panel' }],
  },
});

/** Builds a complete layout from module ids. Start-here and staff are always included, in the right place. */
export function buildModuleTemplate({ id, name, description, modules, essentials = true }) {
  const wanted = new Set(['start', 'staff', ...modules.filter((key) => TEMPLATE_MODULES[key])]);
  const keys = MODULE_ORDER.filter((key) => wanted.has(key));
  const categories = [];
  const channels = [];
  const panels = [];
  const extraRoles = [];
  for (const key of keys) {
    const module = TEMPLATE_MODULES[key];
    const cat = module.category();
    categories.push(cat);
    channels.push(...module.channels(cat.name));
    panels.push(...(module.panels ?? []));
    extraRoles.push(...(module.roles?.() ?? []));
  }
  const built = preset({
    id,
    name,
    description,
    roles: [
      role('Admin', 0xe74c3c, ADMIN_PERMS, { hoist: true, mentionable: true }),
      role('Moderator', 0xe67e22, MOD_PERMS, { hoist: true }),
      role('Staff', 0x3498db, STAFF_PERMS, { hoist: true }),
      role('Rust Player', 0x2ecc71),
      role('Member', 0x95a5a6),
      ...extraRoles,
    ],
    staffRoles: ['Admin', 'Moderator', 'Staff'],
    categories,
    channels,
    panels,
  });
  return essentials ? addEssentials(built) : built;
}

/** "combo-start_server_casino" style ids: any combination of modules, built on demand. */
const comboCache = new Map();
export const comboId = (modules) => `combo-${MODULE_ORDER.filter((key) => modules.includes(key)).join('_')}`;
function comboTemplate(key) {
  const modules = String(key).replace(/^combo-/, '').split('_').filter((entry) => TEMPLATE_MODULES[entry]);
  if (modules.length === 0) return null;
  const id = comboId(modules);
  if (!comboCache.has(id)) {
    const shown = MODULE_ORDER.filter((entry) => modules.includes(entry) && !['start', 'staff'].includes(entry)).map((entry) => TEMPLATE_MODULES[entry].label);
    comboCache.set(id, buildModuleTemplate({ id, name: `Custom: ${shown.join(' + ') || 'Start here'}`.slice(0, 90), description: 'A layout combined from the categories you picked.', modules }));
  }
  return comboCache.get(id);
}

/** The three Rust Console library layouts are rebuilt from modules so they are compact and ordered the same way. */
const LIBRARY_REPLACEMENTS = Object.freeze({
  'preset:rust-standard': buildModuleTemplate({
    id: 'rust-standard',
    name: 'Rust Console: Standard Server',
    description: 'Clean layout for one Rust Console server: start here, server, shop, community, voice and staff.',
    modules: ['server', 'shop', 'community', 'voice'],
    essentials: false,
  }),
  'preset:rust-professional': buildModuleTemplate({
    id: 'rust-professional',
    name: 'Rust Console: Professional Server',
    description: 'Adds the casino, clans, support tickets and a VIP lounge to the standard server.',
    modules: ['server', 'shop', 'casino', 'community', 'clans', 'support', 'vip', 'voice'],
    essentials: false,
  }),
  'preset:rust-network': buildModuleTemplate({
    id: 'rust-network',
    name: 'Rust Console: Network Server',
    description: 'For a network of servers: adds global status next to the professional layout.',
    modules: ['server', 'shop', 'casino', 'community', 'clans', 'support', 'vip', 'global', 'voice'],
    essentials: false,
  }),
});

const BASE_PRESETS = Object.freeze([
  buildModuleTemplate({
    id: 'rust-community',
    name: 'Rust Console Community',
    description: 'Everything: start here, server, shop, casino, community, clans, support, voice and a locked staff category.',
    modules: ['server', 'shop', 'casino', 'community', 'clans', 'support', 'voice'],
    essentials: false,
  }),
  buildModuleTemplate({
    id: 'wipe-server',
    name: 'Rust Wipe Server',
    description: 'Compact wipe community: start here, server, shop, casino and community, no voice.',
    modules: ['server', 'shop', 'casino', 'community'],
    essentials: false,
  }),
  buildModuleTemplate({
    id: 'minimal',
    name: 'Minimal Starter',
    description: 'The smallest useful layout: start here, community and staff.',
    modules: ['community'],
    essentials: false,
  }),
  preset({
    id: 'kobabot-network',
    name: 'KOBAbot Network',
    description:
      'KOBAbot network layout: official leadership (created only in the official guild), assigned server staff, premium tiers, partners, community and kit access roles.',
    roles: [
      role('KOBAbot Owner', '#B300FF', OWNER_PERMS, { hoist: true, mentionable: true }),
      role('KOBAbot Administrator', '#00CC66', NETWORK_ADMIN_PERMS, { hoist: true, mentionable: true }),
      role('KOBAbot Moderator', '#0099FF', NETWORK_MOD_PERMS, { hoist: true }),
      role('Support Team', '#FF1493', SUPPORT_PERMS, { hoist: true }),
      role('Server Owner', '#FF4500', bits('ManageChannels', 'ManageRoles', 'ManageMessages', 'ViewAuditLog', 'ManageWebhooks'), { hoist: true, mentionable: true }),
      role('Server Admin', '#2ECC71', bits('ManageChannels', 'ManageMessages', 'KickMembers', 'ViewAuditLog', 'ManageWebhooks'), { hoist: true }),
      role('Server Moderator', '#9B59B6', bits('KickMembers', 'ModerateMembers', 'ManageMessages', 'ViewAuditLog')),
      role('KOBA PRO', '#1E90FF', '0', { hoist: true }),
      role('VIP', '#00FFFF'),
      role('Donator', '#00FF7F'),
      role('Business', '#FF7A00'),
      role('Creator', '#FF69B4'),
      role('Verified Player', '#FFFFFF'),
      role('Member', '#A52A2A'),
      role('Muted', '#2C3E50'),
      ...KIT_ROLES,
    ],
    staffRoles: [...STAFF_ROLES],
    panels: [{ type: 'support', channelName: 'create-a-ticket' }],
    categories: [
      category('info', READ_ONLY_CATEGORY_OVERWRITES),
      category('rust-server'),
      category('community'),
      category('global-status', READ_ONLY_CATEGORY_OVERWRITES),
      category('koba-staff', STAFF_ONLY_OVERWRITES),
    ],
    channels: [
      text('welcome', 'info', 'Automatic welcome messages and KOBAbot ecosystem links.'),
      text('koba-rules', 'info', 'Complete community rules.'),
      text('how-to-play', 'info', 'Account linking, KOBAbot commands and tutorials.'),
      text('link-account', 'info', 'Connect your console account to KOBAbot with /link.'),
      announcement('announcements', 'info', 'Official KOBAbot network announcements.'),
      text('wipe-schedule', 'info', 'Wipe schedules, ORP and raid rules.'),
      text('koba-links', 'info', 'Official website and dashboard links.'),
      text(
        'global-players-queue',
        'global-status',
        'Combined live player population and queue information across all connected KOBAbot Rust Console servers.',
      ),
      text(
        'global-killfeed',
        'global-status',
        'Combined killfeed from every connected KOBAbot Rust server, validated and updated every 5 seconds.',
      ),
      text('players-queue', 'rust-server', 'Combined live server population and player queue.'),
      text('regional-killfeed', 'rust-server', 'Killfeed threads grouped by each player’s current region.'),
      text('killfeed', 'rust-server', 'PvP killfeed for the Rust server in this Discord the player is actually playing on.'),
      text('raid-alerts', 'rust-server', 'Server-specific RaidLink alerts.'),
      text('talk', 'rust-server', 'General player chat for this server.'),
      text('leaderboard', 'rust-server', 'Server-specific player rankings.'),
      {
        ...text('vip-chat', 'rust-server', 'Restricted to this server\'s VIP and EliteKit44 roles.'),
        overwrites: VIP_ONLY_OVERWRITES,
      },
      { ...text('player-feed', 'koba-staff', 'Live player activity feed.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('note-feed', 'koba-staff', 'Player notes, records and ban histories.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('zorp-feed', 'koba-staff', 'Zoned Offline Raid Protection activity feed.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('admin-feed', 'koba-staff', 'Administrative events and WebRCON overrides.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('admin-chat', 'koba-staff', 'Internal administrator communication.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('mod-chat', 'koba-staff', 'Moderator communication.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('map-owner-commands', 'koba-staff', 'Map owner commands.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('map-admin-commands', 'koba-staff', 'Map admin commands.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('map-mod-commands', 'koba-staff', 'Map moderator commands.'), overwrites: STAFF_ONLY_OVERWRITES },
      text('player-profiles', 'community', 'KOBAbot player identities and master profiles.'),
      text('account-activity', 'community', 'Account linking confirmations and validation logs.'),
      text('koba-rank', 'community', 'KOBA Score, XP tracking and progression badges.'),
      text('challenges', 'community', '1v1 wagered challenge activity.'),
      text('casino', 'community', 'Casino games, jackpots and big wins.'),
      text('SHOP', 'community', 'Coins, wallet and the server store.'),
      text('rewards', 'community', 'Playtime rewards and daily streak bonuses.'),
      text('referrals', 'community', 'Referral codes and leaderboard tracking.'),
      text('rivals', 'community', 'Global rival activity and combat pairings.'),
      text('ranking-movement', 'community', 'Player KOBA Score ranking adjustments.'),
      text('competitions', 'community', 'Competitive events and tournaments.'),
      text('wars', 'community', 'Active inter-clan wars and team matchups.'),
      text('challenge-results', 'community', 'Verified 1v1 challenge results.'),
      text('rivals-updates', 'community', 'Competitive announcements.'),
      { ...text('koba-owner-commands', 'koba-staff', 'Network owner control overrides.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('koba-admin-commands', 'koba-staff', 'Bot infrastructure and licensing tools.'), overwrites: STAFF_ONLY_OVERWRITES },
      { ...text('koba-mod-commands', 'koba-staff', 'Cross-server penalty and enforcement tools.'), overwrites: STAFF_ONLY_OVERWRITES },
      text('staff-chat', 'koba-staff', 'General network staff discussions.'),
      text('staff-announcements', 'koba-staff', 'Internal operational updates.'),
      text('bot-logs', 'koba-staff', 'Global slash command audit history.'),
      text('system-alerts', 'koba-staff', 'WebRCON stability monitoring and socket status alerts.'),
      text('security-logs', 'koba-staff', 'Database security events.'),
      text('fraud-flags', 'koba-staff', 'Suspicious referral activity and balance adjustments.'),
      text('staff-notes', 'koba-staff', 'Internal staff performance records.'),
    ],
  }),
  ...LIBRARY_PRESETS.map((entry) => LIBRARY_REPLACEMENTS[entry.id] ?? entry),
].map(addEssentials));

/**
 * The official KOBAbot layout.
 *
 * It is the network structure plus the leadership roles that only exist in the
 * official guild. Applying it anywhere else skips those four roles, exactly as
 * every other layout does.
 */
const networkPreset = BASE_PRESETS.find((entry) => entry.id === 'preset:kobabot-network');
const networkRoles = networkPreset?.payload.roles ?? [];

// Official-only channels: the features guide, the updates feed (read-only, the bot posts) and the recommendations forum.
const OFFICIAL_FEATURES_CHANNEL = 'koba-features';
export const OFFICIAL_UPDATES_CHANNEL = 'koba-updates';
export const OFFICIAL_RECOMMENDATIONS_CHANNEL = 'recommendations';
export const COMMUNITY_CATEGORY = 'community';
export const OFFICIAL_ONLY_CHANNELS = Object.freeze([OFFICIAL_UPDATES_CHANNEL, OFFICIAL_RECOMMENDATIONS_CHANNEL]);

/**
 * The official layout has its own structure (the Network layout is unchanged).
 *
 * Each category name starts with one emoji (config/category-emojis.js); applying a layout writes the words in bold. Emojis and bold letters are
 * ignored when names are compared, so these reuse the categories of a server built from the older layout ("info", "koba-staff"...)
 * instead of adding a second set. Channel names stay plain so members can type #shop. Channels that did the same job were merged:
 * the map-/koba- command pairs, admin/mod/staff chat, challenge-results, rivals-updates and ranking-movement. Teams, kits, battle
 * pass and bounties now have a home here instead of a separate "kobabot" category.
 */
const OFFICIAL_CATEGORY = Object.freeze({
  info: `${CATEGORY_EMOJI.info} Info`,
  ops: `${CATEGORY_EMOJI.ops} KOBAbot Operations`,
  global: `${CATEGORY_EMOJI.global} Global Status`,
  rust: `${CATEGORY_EMOJI.rust} Rust Server`,
  community: `${CATEGORY_EMOJI.community} Community`,
  shop: `${CATEGORY_EMOJI.shop} Shop & Rewards`,
  staff: `${CATEGORY_EMOJI.staff} KOBA Staff`,
});
const staffText = (name, topic) => ({ ...text(name, OFFICIAL_CATEGORY.staff, topic), overwrites: STAFF_ONLY_OVERWRITES });
const C = OFFICIAL_CATEGORY;
const officialCategories = [
  category(C.info, READ_ONLY_CATEGORY_OVERWRITES),
  // Listed before Operations so the staff rules pick this one; Operations is moved under Info and the staff category to the bottom.
  category(C.staff, STAFF_ONLY_OVERWRITES),
  category(C.ops),
  category(C.global, READ_ONLY_CATEGORY_OVERWRITES),
  category(C.rust),
  category(C.community),
  category(C.shop),
];
const officialChannels = [
  text('welcome', C.info, 'Welcome to KOBA. Start here.'),
  text('koba-rules', C.info, 'Community rules.'),
  text('how-to-play', C.info, 'Linking your console, KOBAbot commands and guides.'),
  announcement('announcements', C.info, 'Official KOBA announcements.'),
  {
    ...announcement(OFFICIAL_UPDATES_CHANNEL, C.info, 'Automatic KOBAbot, website and community updates.'),
    overwrites: [{ type: 'role', name: '@everyone', allow: READ_ONLY, deny: bits('SendMessages') }],
  },
  text(OFFICIAL_FEATURES_CHANNEL, C.info, 'Every KOBAbot feature in one place.'),
  text('koba-links', C.info, 'The KOBA website, shop and dashboard.'),
  text('link-account', C.info, 'Connect your Xbox or PlayStation account.'),
  text('wipe-schedule', C.info, 'Wipe schedules, ORP and raid rules.'),
  {
    name: OFFICIAL_RECOMMENDATIONS_CHANNEL,
    type: CHANNEL_TYPE.forum,
    parentName: C.info,
    topic: 'Suggest features and improvements for KOBAbot and koba.games. One idea per post.',
    overwrites: [
      {
        type: 'role',
        name: '@everyone',
        allow: bits('ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AddReactions', 'CreatePublicThreads', 'SendMessagesInThreads'),
        deny: '0',
      },
    ],
  },
  {
    ...text('kobabot-panel', C.ops, 'Every KOBAbot panel in one place.'),
    overwrites: [{ type: 'role', name: '@everyone', allow: READ_ONLY, deny: bits('SendMessages') }],
  },
  text('global-players-queue', C.global, 'Live players and queues across every connected KOBAbot server.'),
  text('global-killfeed', C.global, 'Kills from every connected KOBAbot server.'),
  text('players-queue', C.rust, 'Live players and queue for this server.'),
  text('killfeed', C.rust, 'PvP kills on this server.'),
  text('regional-killfeed', C.rust, 'Kills grouped by each player\u2019s region.'),
  text('raid-alerts', C.rust, 'Raid alerts for this server.'),
  text('leaderboard', C.rust, 'Server rankings. Refreshes every few minutes.'),
  text('talk', C.rust, 'Player chat for this server.'),
  { ...text('vip-chat', C.rust, 'VIP and EliteKit44 members only.'), overwrites: VIP_ONLY_OVERWRITES },
  text('create-a-ticket', C.community, 'Open a private ticket with the staff team.'),
  text('looking-for-group', C.community, 'Find teammates for your next wipe.'),
  text('player-profiles', C.community, 'KOBA player profiles.'),
  text('koba-rank', C.community, 'KOBA Score, XP, badges and ranking changes.'),
  text('rivals', C.community, 'Rival activity and competitive news.'),
  text('challenges', C.community, '1v1 challenges and their results.'),
  text('competitions', C.community, 'Events and tournaments.'),
  text('teams', C.community, 'Create and manage your clan.'),
  text('wars', C.community, 'Clan wars and matchups.'),
  text('partners', C.community, 'KOBA partners.'),
  voice('General VC', C.community),
  text('shop', C.shop, 'Coins, kits and the server store.'),
  text('kits', C.shop, 'Claim the kits your roles unlock.'),
  text('rewards', C.shop, 'Daily streaks, playtime rewards and crates.'),
  text('battle-pass', C.shop, 'Your tier and the rewards you have earned.'),
  text('casino', C.shop, 'Casino games, jackpots and big wins.'),
  text('bounties', C.shop, 'Place and collect bounties.'),
  text('referrals', C.shop, 'Referral codes and rewards.'),
  staffText('staff-announcements', 'Internal updates for the staff team.'),
  staffText('staff-chat', 'Staff discussion for admins and moderators.'),
  staffText('kobabot-staff', 'The staff panel: every admin tool in one place.'),
  staffText('owner-commands', 'Owner commands for maps and the KOBA network.'),
  staffText('admin-commands', 'Admin commands: maps, bot infrastructure and licences.'),
  staffText('mod-commands', 'Moderator commands: maps and cross-server penalties.'),
  staffText('player-feed', 'Live player activity: joins and leaves.'),
  staffText('admin-feed', 'Administrative events and WebRCON overrides.'),
  staffText('note-feed', 'Player notes, records and ban histories.'),
  staffText('zorp-feed', 'Offline raid protection activity.'),
  staffText('bot-logs', 'Slash command audit history.'),
  staffText('system-alerts', 'WebRCON stability and connection alerts.'),
  staffText('security-logs', 'Security events.'),
  staffText('fraud-flags', 'Suspicious referrals and balance changes.'),
  staffText('staff-notes', 'Internal staff records.'),
];
const officialPanels = [
  { type: 'support', channelName: 'create-a-ticket' },
  { type: 'features', channelName: OFFICIAL_FEATURES_CHANNEL },
  { type: 'hub', channelName: 'kobabot-panel' },
  { type: 'staff-hub', channelName: 'kobabot-staff' },
  { type: 'link', channelName: 'link-account' },
  { type: 'lfg', channelName: 'looking-for-group' },
  { type: 'teams', channelName: 'teams' },
  { type: 'wars', channelName: 'wars' },
  { type: 'shop', channelName: 'shop' },
  { type: 'kits', channelName: 'kits' },
  { type: 'rewards', channelName: 'rewards' },
  { type: 'battlepass', channelName: 'battle-pass' },
  { type: 'games', channelName: 'casino' },
  { type: 'bounties', channelName: 'bounties' },
  { type: 'leaderboards', channelName: 'leaderboard' },
];

const OFFICIAL_PRESET = addEssentials({
  id: 'preset:koba-official',
  name: 'KOBAbot Official',
  description: 'The official KOBAbot guild: leadership roles, the full network structure and every panel.',
  payload: {
    version: 1,
    capturedAt: null,
    guildName: 'KOBAbot Official',
    roles: [
      ...networkRoles,
      ...[
        role('KOBAbot Owner', 0xf1c40f, OWNER_PERMS, { hoist: true, mentionable: true }),
        role('KOBAbot Administrator', 0xe74c3c, NETWORK_ADMIN_PERMS, { hoist: true }),
        role('KOBAbot Moderator', 0xe67e22, NETWORK_MOD_PERMS, { hoist: true }),
        role('Support Team', 0x3498db, SUPPORT_PERMS, { hoist: true }),
      ].filter((entry) => !networkRoles.some((existing) => existing.name === entry.name)),
    ],
    categories: officialCategories,
    channels: officialChannels,
    kits: networkPreset?.payload.kits ?? [],
    panels: officialPanels,
    staffRoles: [...new Set([...(networkPreset?.payload.staffRoles ?? []), ...OFFICIAL_STAFF_ROLES])],
  },
});

export const TEMPLATE_PRESETS = Object.freeze([OFFICIAL_PRESET, ...BASE_PRESETS]);

/**
 * Resolves a preset by its id, with or without the `preset:` prefix.
 *
 * Discord custom ids cannot contain `:`, so buttons built from `preset:name`
 * arrive back as `preset-name`. Accept both forms.
 */
export function getPresetTemplate(id) {
  const key = String(id ?? '').trim();
  const bare = key.replace(/^preset[:\-]/i, '');
  if (/^combo-/.test(bare)) return comboTemplate(bare);
  return TEMPLATE_PRESETS.find((entry) => entry.id === key || entry.id === `preset:${bare}`) ?? null;
}


export function presetSummary(template) {
  const payload = template.payload ?? {};
  return `${payload.roles?.length ?? 0} roles · ${payload.categories?.length ?? 0} categories · ${payload.channels?.length ?? 0} channels`;
}
