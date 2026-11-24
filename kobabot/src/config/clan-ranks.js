/**
 * Canonical clan rank ladder.
 *
 * Every server uses a 25-slot ladder split into five permission tiers. The six
 * built-in templates only change names and artwork; the slots, tier boundaries
 * and permission inheritance never move, so a promotion always means the same
 * thing on every KOBAbot server.
 *
 * Style numbers map to the folders in assets/clan-ranks. The supplied art pack
 * numbers its visual sets differently from the product names, so this mapping
 * is deliberate (see assets/clan-ranks/SOURCE.txt).
 */

export const RANK_SLOT_COUNT = 25;

export const CLAN_RANK_MODES = Object.freeze({
  LOCKED: 'locked',
  CUSTOM: 'custom',
  FULL: 'full',
});

export const CLAN_RANK_MODE_OPTIONS = Object.freeze([
  {
    value: CLAN_RANK_MODES.LOCKED,
    label: 'Locked template — clans use the server ladder',
    description: 'Owners pick the server ladder. Clan leaders cannot rename ranks or change icons.',
  },
  {
    value: CLAN_RANK_MODES.CUSTOM,
    label: 'Clan custom — names and built-in icons',
    description: 'Clans rename their 25 slots and choose any of the 150 built-in badges. Uploads stay off.',
  },
  {
    value: CLAN_RANK_MODES.FULL,
    label: 'Full freedom — custom uploads',
    description: 'Clans can also upload square PNG/WebP badges, subject to owner approval and reports.',
  },
]);

export const CLAN_TEMPLATE_STYLES = Object.freeze({
  1: 2,
  2: 1,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
});

export const CLAN_RANK_TIERS = Object.freeze([
  {
    tier: 1,
    name: 'Entry',
    min: 1,
    max: 5,
    visual: 'Basic bars / single chevrons',
    description: 'New members learning the server.',
  },
  {
    tier: 2,
    name: 'Core',
    min: 6,
    max: 12,
    visual: 'Stacked chevrons / standard badges',
    description: 'Trusted everyday members.',
  },
  {
    tier: 3,
    name: 'Trusted',
    min: 13,
    max: 18,
    visual: 'Officer bars / mid-tier crests',
    description: 'Members trusted with raid storage and invites.',
  },
  {
    tier: 4,
    name: 'Command',
    min: 19,
    max: 24,
    visual: 'Stars / high-tier gold crests',
    description: 'Officers who run the roster and clan info.',
  },
  {
    tier: 5,
    name: 'Leader',
    min: 25,
    max: 25,
    visual: 'Top Master Emblem',
    description: 'Full control of the clan.',
  },
]);

export const RANK_PERMISSIONS = Object.freeze([
  { key: 'clan_chat', tier: 1, label: 'Clan chat', description: 'Use the clan chat channel and clan mentions.' },
  { key: 'guest_door_codes', tier: 1, label: 'Guest door codes', description: 'Receive guest codes for clan doors.' },
  { key: 'basic_respawn_bags', tier: 1, label: 'Basic respawn bags', description: 'Use the clan respawn bag area.' },

  { key: 'main_base_doors', tier: 2, label: 'Main base doors', description: 'Open the core base doors.' },
  { key: 'farm_kit_sharing', tier: 2, label: 'Farm & kit sharing', description: 'Use shared farms and clan kits.' },
  { key: 'standard_loot_boxes', tier: 2, label: 'Standard loot boxes', description: 'Open standard clan loot boxes.' },

  { key: 'raid_storage', tier: 3, label: 'Raid / boom storage', description: 'Access raid and explosive storage.' },
  { key: 'turret_auth', tier: 3, label: 'Turret auth', description: 'Authorise clan turrets.' },
  { key: 'invite_members', tier: 3, label: 'Invite members', description: 'Invite new players to the clan.' },

  { key: 'promote_demote', tier: 4, label: 'Promote / demote', description: 'Promote or demote members up to Tier 3.' },
  { key: 'kick_members', tier: 4, label: 'Kick members', description: 'Remove members below Command tier.' },
  { key: 'edit_clan_info', tier: 4, label: 'Edit clan info', description: 'Edit the clan tag, colour, badge, RaidLink channel and ORP zone.' },

  { key: 'full_control', tier: 5, label: 'Full control', description: 'All clan actions, including war and disband.' },
  { key: 'manage_tiers', tier: 5, label: 'Manage ranks & tiers', description: 'Edit rank names, icons and clan rank setup.' },
  { key: 'transfer_clan', tier: 5, label: 'Transfer clan', description: 'Hand clan ownership to another member.' },
  { key: 'disband_clan', tier: 5, label: 'Disband clan', description: 'Remove the clan and its roster.' },
]);

export const RANK_PERMISSION_KEYS = Object.freeze(RANK_PERMISSIONS.map((permission) => permission.key));

export const DEFAULT_TIER_PERMISSIONS = Object.freeze(
  Object.fromEntries(
    CLAN_RANK_TIERS.map((tier) => [
      String(tier.tier),
      Object.fromEntries(
        RANK_PERMISSIONS.filter((permission) => permission.tier === tier.tier).map((permission) => [permission.key, true]),
      ),
    ]),
  ),
);

const minimalSilver = [
  'Freshspawn',
  'Sleeper',
  'Newcomer',
  'Recruit',
  'Scavenger',
  'Gatherer',
  'Farmer',
  'Builder',
  'Crafter',
  'Scrapper',
  'Runner',
  'Scout',
  'Guard',
  'Defender',
  'Fighter',
  'Gunner',
  'Sniper',
  'Demolitionist',
  'Raider',
  'Veteran',
  'Enforcer',
  'Captain',
  'Co-Leader',
  'Warlord',
  'Leader',
];

const tacticalHex = [
  'Cadet',
  'Trainee',
  'Probationary',
  'Junior Agent',
  'Agent',
  'Field Agent',
  'Recon',
  'Saboteur',
  'Operative',
  'Senior Operative',
  'Tactician',
  'Technician',
  'Breacher',
  'Marksman',
  'Assault',
  'Vanguard',
  'Specialist',
  'Lead Specialist',
  'Handler',
  'Coordinator',
  'Commander',
  'Vice Commander',
  'Chief',
  'Executive',
  'Director',
];

const classicWings = [
  'Private',
  'Private First Class',
  'Specialist',
  'Lance Corporal',
  'Corporal',
  'Sergeant',
  'Staff Sergeant',
  'Sergeant First Class',
  'Master Sergeant',
  'First Sergeant',
  'Sergeant Major',
  'Command Sergeant Major',
  'Warrant Officer',
  'Chief Warrant Officer',
  'Second Lieutenant',
  'First Lieutenant',
  'Captain',
  'Major',
  'Lieutenant Colonel',
  'Colonel',
  'Brigadier General',
  'Major General',
  'Lieutenant General',
  'General',
  'General of the Army',
];

const navalStripes = [
  'Stowaway',
  'Swab',
  'Deckhand',
  'Seaman',
  'Able Seaman',
  'Crewmate',
  'Rigger',
  'Helmsman',
  'Navigator',
  'Gunner',
  'Bosun',
  'Quartermaster',
  'Petty Officer',
  'Chief Petty Officer',
  'Ensign',
  'Sub-Lieutenant',
  'Lieutenant',
  'Lieutenant Commander',
  'Commander',
  'Captain',
  'Commodore',
  'Rear Admiral',
  'Vice Admiral',
  'Admiral',
  'Fleet Admiral',
];

const heavyCrest = [
  'Outsider',
  'Prospect',
  'Initiate',
  'Footman',
  'Mercenary',
  'Hired Gun',
  'Brawler',
  'Cutthroat',
  'Bruiser',
  'Marauder',
  'Pillager',
  'Ravager',
  'Enforcer',
  'Executioner',
  'Butcher',
  'Juggernaut',
  'Champion',
  'Slayer',
  'Destroyer',
  'Dreadnought',
  'Chieftain',
  'Warlord',
  'High Warlord',
  'Conqueror',
  'Overlord',
];

const royalCrest = [
  'Peasant',
  'Squire',
  'Initiate',
  'Page',
  'Foot Soldier',
  'Watchman',
  'Sentinel',
  'Vanguard',
  'Shieldbearer',
  'Lancer',
  'Swordsman',
  'Cavalier',
  'Paladin',
  'Knight',
  'Knight Captain',
  'Templar',
  'Baron',
  'Marshal',
  'High Marshal',
  'Viscount',
  'Earl',
  'Duke',
  'Grand Duke',
  'Prince',
  'Sovereign',
];

export const CLAN_RANK_TEMPLATES = Object.freeze([
  {
    id: 1,
    key: 'minimalist-silver',
    name: 'Minimalist Silver',
    theme: 'Rust Survival',
    style: 2,
    ranks: minimalSilver,
  },
  {
    id: 2,
    key: 'tactical-hex',
    name: 'Tactical Hex',
    theme: 'Spec-Ops',
    style: 1,
    ranks: tacticalHex,
  },
  {
    id: 3,
    key: 'classic-wings',
    name: 'Classic Wings',
    theme: 'Military',
    style: 3,
    ranks: classicWings,
  },
  {
    id: 4,
    key: 'naval-stripes',
    name: 'Naval Stripes',
    theme: 'Crew / Fleet',
    style: 4,
    ranks: navalStripes,
  },
  {
    id: 5,
    key: 'heavy-crest',
    name: 'Heavy Crest',
    theme: 'Mercenary / Warband',
    style: 5,
    ranks: heavyCrest,
  },
  {
    id: 6,
    key: 'royal-crest',
    name: 'Royal Crest',
    theme: 'Empire / Faction',
    style: 6,
    ranks: royalCrest,
  },
]);

export const CLAN_TEMPLATE_OPTIONS = Object.freeze([
  ...CLAN_RANK_TEMPLATES.map((template) => ({
    value: String(template.id),
    label: `${template.name} (Style ${template.id})`,
    description: `${template.theme} · ${template.ranks[0]} → ${template.ranks[24]}`,
  })),
  {
    value: 'custom',
    label: 'Saved server preset',
    description: 'Use a custom ladder saved with /team rank save.',
  },
]);

export function templateById(id) {
  return CLAN_RANK_TEMPLATES.find((template) => template.id === Number(id)) ?? null;
}

export function tierForPosition(position) {
  const value = Math.min(RANK_SLOT_COUNT, Math.max(1, Math.trunc(Number(position) || 1)));
  return CLAN_RANK_TIERS.find((tier) => value >= tier.min && value <= tier.max) ?? CLAN_RANK_TIERS[0];
}

export function rankKey(position) {
  return `r${String(Math.min(RANK_SLOT_COUNT, Math.max(1, Number(position) || 1))).padStart(2, '0')}`;
}

export function builtInRankIcon(style, position) {
  const art = CLAN_TEMPLATE_STYLES[Number(style)] ? Number(style) : 1;
  const rank = Math.min(RANK_SLOT_COUNT, Math.max(1, Math.trunc(Number(position) || 1)));
  return `rank-${art}-${String(rank).padStart(2, '0')}`;
}

/** Rows for a template, with stable r01..r25 keys and the matching visual set. */
export function templateRows(templateId) {
  const template = templateById(templateId) ?? CLAN_RANK_TEMPLATES[0];
  return template.ranks.map((label, index) => {
    const position = index + 1;
    const tier = tierForPosition(position);
    return {
      position,
      key: rankKey(position),
      label,
      icon: builtInRankIcon(template.style, position),
      tier: tier.tier,
      tierName: tier.name,
      style: template.style,
    };
  });
}

/** Legacy ranks and pre-tier ranks map onto the closest slot. */
export function legacyRankPosition(value, fallback = 1) {
  const raw = String(value ?? '').trim().toLowerCase();
  const key = /^r(\d{1,2})$/.exec(raw);
  if (key) return Math.min(RANK_SLOT_COUNT, Math.max(1, Number(key[1])));
  if (/^\d{1,2}$/.test(raw)) return Math.min(RANK_SLOT_COUNT, Math.max(1, Number(raw)));
  if (['leader', 'owner'].includes(raw)) return 25;
  if (['officer', 'co-leader', 'coleader'].includes(raw)) return 13;
  if (['member', 'recruit'].includes(raw)) return 1;
  return fallback;
}

/** Effective permissions are inherited from every tier at or below the rank. */
export function effectivePermissions(tierNumber, tierPermissions = DEFAULT_TIER_PERMISSIONS) {
  const tier = Math.min(5, Math.max(1, Number(tierNumber) || 1));
  const granted = new Set();
  for (let current = 1; current <= tier; current += 1) {
    const own = RANK_PERMISSIONS.filter((permission) => permission.tier === current);
    for (const permission of own) {
      const configured = tierPermissions?.[String(current)]?.[permission.key];
      if (configured ?? true) granted.add(permission.key);
    }
  }
  if (tier === 5) for (const key of RANK_PERMISSION_KEYS) granted.add(key);
  return [...granted];
}

export function normalizeTierPermissions(value) {
  const merged = {};
  for (const tier of CLAN_RANK_TIERS) {
    const key = String(tier.tier);
    merged[key] = { ...DEFAULT_TIER_PERMISSIONS[key], ...(value?.[key] ?? {}) };
    for (const permission of RANK_PERMISSIONS.filter((entry) => entry.tier === tier.tier)) {
      merged[key][permission.key] = Boolean(merged[key][permission.key]);
    }
  }
  return merged;
}

export function permissionDefinition(key) {
  return RANK_PERMISSIONS.find((permission) => permission.key === key) ?? null;
}

export function rankIconLabel(icon) {
  const builtIn = /^rank-(\d+)-(\d{2})$/.exec(String(icon ?? ''));
  if (builtIn) {
    const style = Number(builtIn[1]);
    const template = CLAN_RANK_TEMPLATES.find((entry) => entry.style === style);
    return `${template?.name ?? `Style ${style}`} · rank ${Number(builtIn[2])}`;
  }
  if (String(icon ?? '').startsWith('upload:')) return 'Custom uploaded badge';
  return String(icon ?? 'member');
}
