import { getGuildSettings } from '../../db/repositories/guilds.js';
import { getAccount, rankFor } from '../../db/repositories/players.js';
import { getProgress } from '../../db/repositories/battlepass.js';
import { getTeam } from '../../db/repositories/teams.js';
import { badgesFor, listBadges } from '../badge-service.js';
import { clanRankForMember } from '../clan-service.js';
import { escapeDiscordText, formatNumber, gridRef, truncate } from '../../utils/format.js';
import { personalRank } from '../../ui/rank-icons.js';
import { economyScopeKey } from '../economy-service.js';

/**
 * Helios-compatible game feed placeholders plus the KOBA namespace.
 *
 * One registry drives the in-game token list, editor help, validation and
 * samples. Legacy lowercase tokens ({killer}, {weapon}, ...) are handled by
 * killfeed.js and remain untouched for existing templates.
 *
 * Unknown tokens are deliberately left in the rendered text so a typo stays
 * visible instead of silently becoming an empty string.
 */

const SIDES = Object.freeze([
  ['Killer', 'killer', "killer's"],
  ['Victim', 'victim', "victim's"],
]);

const entry = (token, category, label, description, { side = null, group = 'general', sample = '—', embedOnly = false, allowsSlug = false } = {}) => ({
  token,
  category,
  label,
  description,
  side,
  group,
  sample,
  embedOnly,
  allowsSlug,
});

const general = (token, category, label, description, sample = '—', options = {}) =>
  entry(token, category, label, description, { ...options, sample });

const sides = (name, category, label, description, sample = '—', { group = 'general', embedOnly = false } = {}) =>
  SIDES.map(([tokenSide, side]) =>
    entry(
      `${tokenSide}${name}`,
      category,
      `${tokenSide} ${label}`,
      description.replaceAll("{side}'s", `${side}'s`).replaceAll('{side}', side),
      { side, group, sample, embedOnly },
    ),
  );

const pvp = (name, label, description, sample = '0') =>
  sides(name, 'PvP', label, description, sample, { group: 'pvp' });

const pve = (name, label, description, sample = '0') =>
  sides(name, 'PvE', label, description, sample, { group: 'pve' });

export const PLACEHOLDER_REGISTRY = Object.freeze([
  general('KillerPlayerName', 'Identity', 'Killer player name', "The killer's in-game name.", 'KOBA'),
  general('VictimPlayerName', 'Identity', 'Victim player name', "The victim's in-game name.", 'Rival'),
  ...sides('Kills', 'Combat', 'Kills', 'Total kills for the {side}.', '12'),
  ...sides('Deaths', 'Combat', 'Deaths', 'Total deaths for the {side}.', '4'),
  ...sides('KD', 'Combat', 'K/D', 'Kill/death ratio for the {side}, rounded to two decimals.', '3.00'),
  ...sides('Streak', 'Combat', 'Current streak', 'Current kill streak for the {side}; Helios alias for CurrentStreak.', '3'),
  ...sides('CurrentStreak', 'Combat', 'Current streak', 'Current kill streak for the {side}.', '3'),
  ...sides('BestStreak', 'Combat', 'Best streak', 'Best kill streak for the {side}.', '7'),
  ...sides('Wallet', 'Currency', 'Wallet', "The {side}'s primary wallet balance. Multi-currency wallets are not available yet.", '1,240'),
  ...sides('XP', 'Progression', 'XP', 'Lifetime XP for the {side}.', '8,420'),
  ...sides('Level', 'Progression', 'Level', 'Personal level for the {side}.', '42'),
  ...sides('Rank', 'Progression', 'Personal rank', "The {side}'s personal level rank name. This is not a clan rank.", 'Silver'),
  ...sides('RankIcon', 'Progression', 'Personal rank icon', "The {side}'s personal rank icon key for embeds.", 'silver', {
    embedOnly: true,
  }),
  ...sides('RivalPoints', 'Progression', 'Rival points', 'Rival wins for the {side}; separate from KOBA Score.', '7'),
  ...sides('KobaScore', 'Progression', 'KOBA Score', "The {side}'s current KOBA Score.", '1,240'),
  ...sides('KobaRank', 'Progression', 'KOBA rank', "The {side}'s leaderboard position by KOBA Score, or — when unavailable.", '3'),
  ...sides('ClanName', 'Clan', 'Clan name', "The {side}'s clan name.", 'KOBA Clan'),
  ...sides('ClanTag', 'Clan', 'Clan tag (bracketed)', "The {side}'s clan tag in [TAG] form for Helios compatibility.", '[ABC]'),
  ...sides('ClanTagRaw', 'Clan', 'Clan tag (raw)', "The {side}'s clan tag without brackets.", 'ABC'),
  ...sides('ClanRank', 'Clan', 'Clan rank', "The {side}'s clan rank name, for example Officer.", 'Officer'),
  ...sides('ClanRankSlot', 'Clan', 'Clan rank slot', "The {side}'s numeric clan rank slot, 1-25.", '13'),
  ...sides('ClanBadge', 'Clan', 'Clan badge name', "The {side}'s clan badge name, not an emoji.", 'First Blood'),
  ...sides('TeamTag', 'Clan', 'Team tag (raw)', 'Raw team tag for the {side}; kept for existing templates.', 'ABC'),
  ...sides('TeamName', 'Clan', 'Team name', 'Team name for the {side}; kept for existing templates.', 'KOBA Clan'),
  ...sides('AchievementCount', 'Achievements', 'Achievement count', 'Number of achievements held by the {side}.', '4'),
  ...sides('Achievements', 'Achievements', 'Achievements', 'Comma-separated achievement names for the {side}, capped at three plus +N more.', 'First Blood, Hunter, Survivor +1 more'),
  ...sides('LatestAchievement', 'Achievements', 'Latest achievement', 'Most recently awarded achievement name for the {side}.', 'Survivor'),
  ...sides('AchievementIcons', 'Achievements', 'Achievement icons', 'Achievement icon keys for the {side}; intended for embeds, not game chat.', 'first_blood, hunter', {
    embedOnly: true,
  }),
  ...sides('BattlePassTier', 'Battle pass', 'Battle pass tier', 'Current battle pass tier for the {side}.', '3'),
  ...sides('BattlePassXP', 'Battle pass', 'Battle pass XP', 'Total battle pass XP for the {side}.', '1,250'),
  ...sides('BattlePassProgress', 'Battle pass', 'Battle pass progress', 'Current XP against the next tier threshold for the {side}.', '1,250 / 2,000 XP'),
  ...sides('BattlePassPremium', 'Battle pass', 'Battle pass premium', 'Premium or Free battle pass status for the {side}.', 'Premium'),
  ...pvp('PvPKills', 'PvP kills', 'PvP kills for the {side}.', '3'),
  ...pvp('PvPDeaths', 'PvP deaths', 'PvP deaths for the {side}.', '1'),
  ...pvp('PvPKD', 'PvP K/D', 'PvP kill/death ratio for the {side}.', '3.00'),
  ...pve('PvEKills', 'PvE kills', 'PvE kills for the {side}.', '9'),
  ...pve('PvEDeaths', 'PvE deaths', 'PvE deaths for the {side}.', '2'),
  ...pve('PvEKD', 'PvE K/D', 'PvE kill/death ratio for the {side}.', '4.50'),
  general('Currency', 'Currency', 'Currency name', "The server's primary currency name. Use a configured slug for another display label.", 'coins', {
    allowsSlug: true,
  }),
  general('Stolen', 'Currency', 'Stolen amount', 'Amount taken from the victim on this kill.', '120'),
  general('Distance', 'Match', 'Distance', 'Killer-to-victim distance in metres, or Mystery Box when unavailable.', '42m'),
  general('Server', 'Match', 'Server', 'Server label for the kill event.', 'Main Server'),
  general('ServerName', 'Match', 'Server name', 'Alias for {Server}.', 'Main Server'),
  general('Grid', 'Match', 'Grid reference', 'Map grid reference for the kill event.', 'K12'),
  general('Weapon', 'Match', 'Weapon', 'Weapon used for the kill.', 'Assault Rifle'),
]);

export const PLACEHOLDER_DEFINITIONS = Object.freeze(
  Object.fromEntries(PLACEHOLDER_REGISTRY.map((definition) => [definition.token, definition])),
);

const tokenList = (group) => Object.freeze(PLACEHOLDER_REGISTRY.filter((definition) => definition.group === group).map((definition) => `{${definition.token}}`));

/** All Helios-compatible and KOBA tokens that are safe to insert in a layout. */
export const GENERAL_PLACEHOLDERS = tokenList('general');
export const PVP_PLACEHOLDERS = tokenList('pvp');
export const PVE_PLACEHOLDERS = tokenList('pve');

export const LEGACY_TOKENS = Object.freeze(
  new Set(['killer', 'victim', 'weapon', 'distance', 'grid', 'killer_clan', 'victim_clan', 'killer_id', 'victim_id', 'server', 'region', 'time']),
);

const TOKEN_PATTERN = /\{([A-Za-z_]\w*)(?::([a-z0-9][a-z0-9-]*))?\}/g;

/** True when a template asks for a PvE statistic, used to route PvE events. */
export function usesPvePlaceholder(template) {
  return PVE_PLACEHOLDERS.some((token) => String(template ?? '').includes(token));
}

/** Stable slug used by currency placeholders; never derived from a wallet field. */
export function currencySlug(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, 32);
}

/** Configured display currencies that may be used with {Currency:slug}. */
export function configuredCurrencies(settings) {
  const primary = String(settings?.economy?.currency ?? 'coins').trim() || 'coins';
  const labels = [
    primary,
    ...(Array.isArray(settings?.shop?.currencies) ? settings.shop.currencies : []),
    settings?.marketplace?.currency,
    settings?.marketplace?.vip?.currency,
  ];
  const seen = new Set();
  const result = [];
  for (const label of labels) {
    const name = String(label ?? '').trim();
    const slug = currencySlug(name);
    if (!name || !slug || seen.has(slug)) continue;
    seen.add(slug);
    result.push({ name, slug, token: `{Currency:${slug}}` });
  }
  return result;
}

/** Editor/autocomplete rows for every registry token and configured currency. */
export function placeholderChoices({ group = null, settings = null } = {}) {
  const choices = PLACEHOLDER_REGISTRY.filter((definition) => !group || definition.group === group).map((definition) => ({
    token: `{${definition.token}}`,
    label: definition.label,
    description: definition.description,
    category: definition.category,
    sample: definition.sample,
    embedOnly: definition.embedOnly,
  }));

  if (!group || group === 'general') {
    for (const currency of configuredCurrencies(settings)) {
      choices.push({
        token: currency.token,
        label: `Currency · ${currency.name}`,
        description: `Use ${currency.name} as the display label. Balances still use the primary wallet.`,
        category: 'Currency',
        sample: currency.name,
        embedOnly: false,
      });
    }
  }

  return choices;
}

/** Currency rows for an editor picker: display name plus the stable token. */
export function currencyChoices(settings) {
  return configuredCurrencies(settings);
}

/** Compact help text for a settings modal; callers can truncate for Discord. */
export function placeholderHelpText({ group = null, limit = 40, settings = null } = {}) {
  return placeholderChoices({ group, settings })
    .slice(0, limit)
    .map((choice) => `${choice.token} — ${choice.description}`)
    .join('\n');
}

/** Extracts known/unknown token names, including an optional currency suffix. */
export function templateTokens(template) {
  return [...String(template ?? '').matchAll(TOKEN_PATTERN)].map((match) => ({
    name: match[1],
    slug: match[2] ?? null,
    token: match[0],
  }));
}

/**
 * Validates a killfeed layout before saving.
 *
 * Unknown tokens are warnings, not substitutions: they stay visible at render
 * time. Wallet:<slug> is explicitly warned because KOBAbot currently has one
 * wallet per economy scope, not one wallet per display label.
 */
export function validateKillfeedTemplate(template, { settings = null } = {}) {
  const text = String(template ?? '');
  const errors = [];
  const warnings = [];
  const unknown = [];
  const currencies = new Set(configuredCurrencies(settings).map((entry) => entry.slug));

  if (text.length > 2000) {
    errors.push(`Template is ${text.length} characters; Discord messages are limited to 2,000. Shorten it before saving.`);
  }
  if (/@everyone|@here/.test(text) || /<@[!&]?\d+>/.test(text)) {
    warnings.push('Template contains a Discord mention. Killfeeds send with mentions disabled, but remove it unless it is intentional.');
  }

  for (const token of templateTokens(text)) {
    if (LEGACY_TOKENS.has(token.name)) continue;
    const definition = PLACEHOLDER_DEFINITIONS[token.name];
    if (!definition) {
      unknown.push(token.token);
      warnings.push(`Unknown placeholder ${token.token} will stay visible.`);
      continue;
    }
    if (!token.slug) continue;
    if (token.name === 'Currency') {
      if (!currencies.has(token.slug)) {
        warnings.push(`${token.token} is not one of the configured currency labels; it will stay visible.`);
      }
      continue;
    }
    if (token.name === 'KillerWallet' || token.name === 'VictimWallet') {
      warnings.push(`${token.token} is not available yet: KOBAbot has one wallet per economy scope, not one balance per display currency. Use {${token.name}}.`);
      continue;
    }
    warnings.push(`${token.token} does not accept a currency suffix and will stay visible.`);
  }

  return { ok: errors.length === 0, errors, warnings: [...new Set(warnings)], unknown: [...new Set(unknown)] };
}

/** K/D rounded to two decimals; zero deaths never divide by zero. */
export function playerRatio(kills, deaths) {
  const value = Math.max(0, Number(kills) || 0) / Math.max(1, Math.max(0, Number(deaths) || 0));
  return value.toFixed(2);
}

export function playerStatFields(account) {
  const kills = Math.max(0, Number(account?.kills) || 0);
  const deaths = Math.max(0, Number(account?.deaths) || 0);
  const pvpKills = Math.max(0, Number(account?.pvp_kills) || 0);
  const pvpDeaths = Math.max(0, Number(account?.pvp_deaths) || 0);
  const pveKills = Math.max(0, Number(account?.pve_kills) || 0);
  const pveDeaths = Math.max(0, Number(account?.pve_deaths) || 0);
  const currentStreak = Math.max(0, Number(account?.kill_streak) || 0);
  const level = Math.max(1, Number(account?.level) || 1);
  const rank = personalRank(level);

  return {
    kills,
    deaths,
    xp: Math.max(0, Number(account?.xp) || 0),
    level,
    // Game chat can only carry the rank name; embeds can attach rankIcon.
    rank: rank.label,
    rankIcon: rank.icon,
    // Rival wins are deliberately separate from KOBA Score.
    rivalPoints: Math.max(0, Number(account?.rival_wins) || 0),
    kobaScore: Math.max(0, Number(account?.astro_score) || 0),
    currentStreak,
    bestStreak: Math.max(currentStreak, Number(account?.best_kill_streak) || 0),
    kd: playerRatio(kills, deaths),
    pvpKills,
    pvpDeaths,
    pvpKd: playerRatio(pvpKills, pvpDeaths),
    pveKills,
    pveDeaths,
    pveKd: playerRatio(pveKills, pveDeaths),
    wallet: Math.max(0, Number(account?.wallet) || 0),
  };
}

/** `123m` when a distance was tracked, otherwise the Helios fallback label. */
export function distanceLabel(meters) {
  const value = Number(meters);
  return Number.isFinite(value) && value >= 0 ? `${Math.round(value)}m` : 'Mystery Box';
}

export function gridLabel(coordinates) {
  if (!coordinates) return '--';
  return coordinates.grid ?? gridRef(coordinates.x, coordinates.z);
}

function safeName(value, fallback = 'Unknown') {
  const text = String(value ?? '').trim();
  return escapeDiscordText(text ? text : fallback);
}

function achievementList(names) {
  const labels = names.filter(Boolean);
  if (!labels.length) return '—';
  const shown = labels.slice(0, 3).join(', ');
  return labels.length > 3 ? `${shown} +${labels.length - 3} more` : shown;
}

function achievementsFor(guildId, userId, catalog) {
  if (!userId) return [];
  return badgesFor(guildId, userId).map((row) => {
    const id = String(row.badge_id ?? row.badgeId ?? row.id ?? '');
    const definition = catalog.get(id);
    return {
      id,
      label: escapeDiscordText(definition?.label ?? id),
      icon: definition?.icon ?? id,
    };
  });
}

function battlePassFields(guildId, userId, settings) {
  const progress = userId ? getProgress(guildId, userId) : null;
  const xp = Math.max(0, Number(progress?.xp) || 0);
  const tier = Math.max(0, Number(progress?.tier) || 0);
  const ranks = Array.isArray(settings?.battlePass?.ranks) ? settings.battlePass.ranks : [];
  const nextRank = ranks.find((rank) => Number(rank.xp) > xp);
  const step = Math.max(10, Number(settings?.battlePass?.xpPerTier) || 1000);
  const nextXp = Math.max(0, Number(nextRank?.xp) || (tier + 1) * step);

  return {
    tier: formatNumber(tier),
    xp: formatNumber(xp),
    progress: `${formatNumber(xp)} / ${formatNumber(nextXp)} XP`,
    premium: progress?.premium ? 'Premium' : 'Free',
  };
}

function clanFields(guildId, person, settings, catalog) {
  const team = person?.teamId ? getTeam(person.teamId) : null;
  const tag = safeName(person?.teamTag || team?.tag, '');
  const name = safeName(person?.teamName || team?.name, '');
  const rank = team && person?.userId ? clanRankForMember(guildId, team, person.userId, settings) : null;
  const badge = team?.badge ? catalog.get(String(team.badge)) : null;

  return {
    name: name || '—',
    tag: tag ? `[${tag}]` : '',
    tagRaw: tag,
    rank: rank?.label ? escapeDiscordText(rank.label) : '—',
    rankSlot: rank ? formatNumber(rank.position) : '—',
    badge: badge?.label ? escapeDiscordText(badge.label) : '—',
  };
}

/**
 * Resolves every placeholder for one kill event. Linked players are read from
 * the players table, so the numbers match the leaderboards exactly. Callers pass
 * identity from resolveIdentity() and, when known, the killer's last coordinates.
 */
export function buildPlaceholders({ guildId, event, settings = null, identity = {}, killerCoords = null, serverLabel = null }) {
  const config = settings ?? getGuildSettings(guildId);
  const killer = playerStatFields(identity?.killer?.userId ? getAccount(guildId, identity.killer.userId) : null);
  const victim = playerStatFields(identity?.victim?.userId ? getAccount(guildId, identity.victim.userId) : null);
  // Wallet placeholders follow the configured economy bucket; the rest of the
  // stats stay on the guild row so global currency does not zero them out.
  const walletScope = identity?.killer?.userId || identity?.victim?.userId ? economyScopeKey(guildId, config) : guildId;
  const killerWallet = identity?.killer?.userId ? getAccount(walletScope, identity.killer.userId) : null;
  const victimWallet = identity?.victim?.userId ? getAccount(walletScope, identity.victim.userId) : null;

  const coords = event?.coordinates ?? null;
  const storedDistance = event?.distance === null || event?.distance === undefined ? NaN : Number(event.distance);
  const measuredDistance =
    Number.isFinite(storedDistance)
      ? storedDistance
      : killerCoords && coords
        ? Math.hypot(killerCoords.x - coords.x, killerCoords.y - coords.y, killerCoords.z - coords.z)
        : NaN;

  const stolen = Number.isFinite(Number(event?.stolen)) ? Math.max(0, Math.trunc(Number(event.stolen))) : 0;
  const currency = safeName(config?.economy?.currency, 'coins');
  const currencies = configuredCurrencies(config);
  const badgeCatalog = new Map(listBadges(guildId).map((badge) => [String(badge.id), badge]));
  const serverName = safeName(serverLabel ?? event?.serverLabel, 'Unknown');
  const weapon = safeName(event?.weapon, 'Unknown');

  const values = {
    KillerPlayerName: truncate(safeName(event?.killer?.name), 40),
    VictimPlayerName: truncate(safeName(event?.victim?.name), 40),
    KillerWallet: formatNumber(killerWallet?.wallet ?? killer.wallet),
    VictimWallet: formatNumber(victimWallet?.wallet ?? victim.wallet),
    Currency: currency,
    Stolen: formatNumber(stolen),
    Distance: distanceLabel(measuredDistance),
    Grid: gridLabel(coords),
    Server: serverName,
    ServerName: serverName,
    Weapon: weapon,
  };

  for (const { name, slug } of currencies) {
    values[`Currency:${slug}`] = name;
  }

  for (const [side, stats, person] of [
    ['Killer', killer, identity?.killer],
    ['Victim', victim, identity?.victim],
  ]) {
    const clan = clanFields(guildId, person, config, badgeCatalog);
    const pass = battlePassFields(guildId, person?.userId, config);
    const awards = achievementsFor(guildId, person?.userId, badgeCatalog);
    const achievementNames = awards.map((award) => award.label);
    const kobaRank = person?.userId ? rankFor(guildId, person.userId, 'astro_score') : null;

    values[`${side}Kills`] = formatNumber(stats.kills);
    values[`${side}XP`] = formatNumber(stats.xp);
    values[`${side}Level`] = formatNumber(stats.level);
    values[`${side}Rank`] = stats.rank;
    values[`${side}RankIcon`] = stats.rankIcon;
    values[`${side}RivalPoints`] = formatNumber(stats.rivalPoints);
    values[`${side}RivalWins`] = formatNumber(stats.rivalPoints);
    values[`${side}KobaScore`] = formatNumber(stats.kobaScore);
    values[`${side}KobaRank`] = kobaRank ? formatNumber(kobaRank) : '—';
    values[`${side}ClanName`] = clan.name;
    values[`${side}ClanTag`] = clan.tag;
    values[`${side}ClanTagRaw`] = clan.tagRaw;
    values[`${side}ClanRank`] = clan.rank;
    values[`${side}ClanRankSlot`] = clan.rankSlot;
    values[`${side}ClanBadge`] = clan.badge;
    values[`${side}TeamTag`] = clan.tagRaw;
    values[`${side}TeamName`] = clan.name === '—' ? '' : clan.name;
    values[`${side}AchievementCount`] = formatNumber(awards.length);
    values[`${side}Achievements`] = achievementList(achievementNames);
    values[`${side}LatestAchievement`] = achievementNames[0] ?? '—';
    values[`${side}AchievementIcons`] = awards.length ? awards.map((award) => award.icon).join(', ') : '—';
    values[`${side}BattlePassTier`] = pass.tier;
    values[`${side}BattlePassXP`] = pass.xp;
    values[`${side}BattlePassProgress`] = pass.progress;
    values[`${side}BattlePassPremium`] = pass.premium;
    values[`${side}Deaths`] = formatNumber(stats.deaths);
    values[`${side}CurrentStreak`] = formatNumber(stats.currentStreak);
    values[`${side}BestStreak`] = formatNumber(stats.bestStreak);
    values[`${side}KD`] = stats.kd;
    // Helios also exposes {KillerStreak}; it is the current streak.
    values[`${side}Streak`] = formatNumber(stats.currentStreak);
    values[`${side}PvPKills`] = formatNumber(stats.pvpKills);
    values[`${side}PvPDeaths`] = formatNumber(stats.pvpDeaths);
    values[`${side}PvPKD`] = stats.pvpKd;
    values[`${side}PvEKills`] = formatNumber(stats.pveKills);
    values[`${side}PvEDeaths`] = formatNumber(stats.pveDeaths);
    values[`${side}PvEKD`] = stats.pveKd;
  }

  return values;
}

/** Rank and badge icon for an embed caller; text templates use {KillerRank}. */
export function rankForPlayer(guildId, userId) {
  if (!userId) return null;
  return personalRank(getAccount(guildId, userId)?.level ?? 1);
}

/**
 * Replaces known tokens and leaves unknown ones in place. The optional suffix
 * is resolved only when a matching value exists, so {KillerWallet:gold} stays
 * visible rather than pretending a second wallet exists.
 */
export function applyPlaceholders(template, values) {
  return String(template ?? '').replaceAll(TOKEN_PATTERN, (match, key, slug) => {
    const resolved = slug ? `${key}:${slug}` : key;
    return resolved in values ? String(values[resolved]) : match;
  });
}
