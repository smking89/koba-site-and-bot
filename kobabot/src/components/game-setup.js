import { TextInputStyle } from 'discord.js';
import { MAX_WAGER, SOLO_GAME_IDS, MULTIPLAYER_GAME_IDS, PRIZE_POOL_GAME_IDS, getGameConfig } from '../services/games/game-config.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { DEFAULT_GUILD_SETTINGS } from '../config/defaults.js';
import { modal, customId } from '../ui/components.js';
import { parseIntStrict } from '../utils/parse.js';
import { ValidationError } from '../core/errors.js';

/** Admin-only game setup actions, reached from the /play Game Setup button. */
export default {
  id: 'setup',
  access: 'admin',
  async execute(ctx) {
    const [action, scope, argGameId] = ctx.args;
    const gameId = ctx.values?.[0] ?? argGameId;

    if (action === 'open') return ctx.panel('game-setup');

    if (action === 'quick' || action === 'reset') {
      const games = structuredClone(DEFAULT_GUILD_SETTINGS.games);
      if (action === 'quick') {
        const current = rawGames(ctx);
        games.jackpot = current.jackpot ?? games.jackpot;
        games.itemSpin = current.itemSpin ?? games.itemSpin;
      }
      await save(ctx, games);
      return ctx.panel('play');
    }

    if (action === 'toggle') {
      if (!['solo', 'multiplayer'].includes(scope)) return ctx.panel('game-setup');
      const valid = scope === 'solo' ? SOLO_GAME_IDS : MULTIPLAYER_GAME_IDS;
      if (!valid.includes(gameId)) throw new ValidationError('Unknown game.');

      const games = rawGames(ctx);
      const group = games[scope] ?? {};
      games[scope] = { ...group, [gameId]: group[gameId] === false };
      await save(ctx, games);
      return ctx.panel('game-setup');
    }

    if (action === 'all') {
      const enable = scope === 'on';
      const games = rawGames(ctx);
      if (enable) games.enabled = true;
      games.soloEnabled = enable;
      games.multiplayerEnabled = enable;
      games.solo = Object.fromEntries(SOLO_GAME_IDS.map((id) => [id, enable]));
      games.multiplayer = Object.fromEntries(MULTIPLAYER_GAME_IDS.map((id) => [id, enable]));
      await save(ctx, games);
      return ctx.panel('game-setup');
    }

    if (action === 'casino') {
      const games = rawGames(ctx);
      games.enabled = scope === 'open';
      await save(ctx, games);
      return ctx.panel('game-setup');
    }

    if (action === 'limits') {
      const games = rawGames(ctx);
      const min = Number(games.minWager) || 1;
      const max = Number(games.maxWager) || 100_000;
      return ctx.modal(
        modal({
          id: customId('setup', 'save-limits'),
          title: 'Casino wager limits',
          fields: [
            { id: 'min', label: 'Minimum wager', value: min, required: true },
            { id: 'max', label: 'Maximum wager', value: max, required: true },
          ],
        }),
      );
    }

    if (action === 'jackpot') {
      const jackpot = rawGames(ctx).jackpot ?? {};
      return ctx.modal(
        modal({
          id: customId('setup', 'save-jackpot'),
          title: 'Jackpot settings',
          fields: [
            { id: 'seed', label: 'Starting jackpot (coins)', value: Number(jackpot.seed ?? 2_500), required: true },
            { id: 'min', label: 'Smallest payout (coins)', value: Number(jackpot.min ?? 2_500), required: true },
            { id: 'rake', label: 'Share of each bet added, in % (0-25)', value: Number(jackpot.rakePercent ?? 2), required: true },
            { id: 'milestone', label: 'Announce when it passes (0 = never)', value: Number(jackpot.milestoneThreshold ?? 10_000), required: true },
          ],
        }),
      );
    }

    if (action === 'save-jackpot') {
      const seed = parseIntStrict(ctx.option('seed'), { min: 1, max: MAX_WAGER, label: 'starting jackpot' });
      const min = parseIntStrict(ctx.option('min'), { min: 1, max: MAX_WAGER, label: 'smallest payout' });
      const rakePercent = parseIntStrict(ctx.option('rake'), { min: 0, max: 25, label: 'share of each bet' });
      const milestoneThreshold = parseIntStrict(ctx.option('milestone'), { min: 0, max: MAX_WAGER, label: 'announcement amount' });
      const games = rawGames(ctx);
      games.jackpot = { ...(games.jackpot ?? {}), seed, min, rakePercent, milestoneThreshold };
      await save(ctx, games);
      return ctx.panel('game-setup');
    }

    if (action === 'jackpot-odds') {
      const odds = rawGames(ctx).jackpot?.odds ?? { slots: 4_000, wheel: 3_000, crash: 2_500 };
      return ctx.modal(
        modal({
          id: customId('setup', 'save-jackpot-odds'),
          title: 'Jackpot odds',
          fields: [
            { id: 'slots', label: 'Slots: jackpot chance is 1 in', value: Number(odds.slots ?? 4_000), required: true, placeholder: 'A bigger number makes it rarer' },
            { id: 'wheel', label: 'Wheel: jackpot chance is 1 in', value: Number(odds.wheel ?? 3_000), required: true },
            { id: 'crash', label: 'Crash: jackpot chance is 1 in', value: Number(odds.crash ?? 2_500), required: true },
          ],
        }),
      );
    }

    if (action === 'save-jackpot-odds') {
      const odds = {};
      for (const game of ['slots', 'wheel', 'crash']) {
        odds[game] = parseIntStrict(ctx.option(game), { min: 1, max: 100_000_000, label: `${game} odds` });
      }
      const games = rawGames(ctx);
      games.jackpot = { ...(games.jackpot ?? {}), odds };
      await save(ctx, games);
      return ctx.panel('game-setup');
    }

    if (action === 'jackpot-raffle') {
      const raffle = rawGames(ctx).jackpot?.raffle ?? {};
      const prizes = raffle.prizes ?? { first: 5_000, second: 2_500, third: 1_000 };
      const shares = raffle.poolShares ?? { first: 50, second: 30, third: 20 };
      const tiers = raffle.tiers ?? [
        { id: 'bronze', label: 'Bronze', cost: 100, entries: 1 },
        { id: 'silver', label: 'Silver', cost: 250, entries: 3 },
        { id: 'gold', label: 'Gold', cost: 500, entries: 7 },
      ];
      return ctx.modal(
        modal({
          id: customId('setup', 'save-jackpot-raffle'),
          title: 'Jackpot raffle',
          fields: [
            { id: 'enabled', type: 'select', label: 'Raffle', value: raffle.enabled === false ? 'off' : 'on', options: [{ label: 'On', value: 'on' }, { label: 'Off', value: 'off' }] },
            { id: 'mode', type: 'select', label: 'How prizes are paid', value: raffle.prizeMode === 'fixed' ? 'fixed' : 'pool', options: [{ label: 'A share of the jackpot', value: 'pool', description: 'Winners split the jackpot by the percentages below' }, { label: 'Fixed amounts', value: 'fixed', description: 'Winners get the set amounts below' }] },
            { id: 'prizes', label: 'Fixed prizes: 1st / 2nd / 3rd (coins)', value: `${prizes.first} / ${prizes.second} / ${prizes.third}`, required: true },
            { id: 'shares', label: 'Jackpot shares: 1st / 2nd / 3rd (%)', value: `${shares.first} / ${shares.second} / ${shares.third}`, required: true },
            { id: 'tiers', label: 'Tickets, one per line', value: tiers.map((t) => `${t.label} - ${t.cost} coins - ${t.entries} ${t.entries === 1 ? 'entry' : 'entries'}`).join('\n'), required: true, style: TextInputStyle.Paragraph, placeholder: 'Bronze - 100 coins - 1 entry' },
          ],
        }),
      );
    }

    if (action === 'save-jackpot-raffle') {
      const enabled = String(ctx.option('enabled') ?? 'on') !== 'off';
      const prizeMode = String(ctx.option('mode') ?? 'pool') === 'fixed' ? 'fixed' : 'pool';
      const prizes = threeNumbers(ctx.option('prizes'), 'prize', MAX_WAGER);
      const poolShares = threeNumbers(ctx.option('shares'), 'share', 100);
      const tiers = parseTicketTiers(ctx.option('tiers'));
      if (prizeMode === 'fixed' && prizes.first + prizes.second + prizes.third <= 0) {
        throw new ValidationError('Set at least one fixed prize.');
      }
      if (prizeMode === 'pool' && poolShares.first + poolShares.second + poolShares.third <= 0) {
        throw new ValidationError('Set at least one jackpot share.');
      }

      const games = rawGames(ctx);
      games.jackpot = {
        ...(games.jackpot ?? {}),
        raffle: { enabled, prizeMode, prizes, poolShares, tiers },
      };
      await save(ctx, games);
      return ctx.panel('jackpot');
    }

    if (action === 'prize-pools') {
      const pools = getGameConfig(ctx.guildId).prizePools ?? {};
      return ctx.modal(
        modal({
          id: customId('setup', 'save-prize-pools'),
          title: 'Game prize pool',
          fields: [
            { id: 'game', type: 'select', label: 'Game', placeholder: 'Choose a game', value: PRIZE_POOL_GAME_IDS[0], options: PRIZE_POOL_GAME_IDS.map((id) => ({ label: gameTitle(id), value: id, description: pools[id]?.enabled ? `On: ${(pools[id].prizes ?? []).join(', ')}` : 'Off' })) },
            { id: 'status', type: 'select', label: 'Prize pool', value: 'on', options: [{ label: 'On', value: 'on' }, { label: 'Off', value: 'off' }] },
            { id: 'prizes', label: 'Prizes in coins, best first', placeholder: '5000, 2500, 1000', style: TextInputStyle.Paragraph, required: false },
          ],
        }),
      );
    }

    if (action === 'save-prize-pools') {
      const game = String(ctx.option('game') ?? '');
      if (!PRIZE_POOL_GAME_IDS.includes(game)) throw new ValidationError('Choose a game.');
      const on = String(ctx.option('status') ?? 'on') !== 'off';
      const prizes = amounts(ctx.option('prizes'), 20).map((value, index) => parseIntStrict(value, { min: 1, max: MAX_WAGER, label: `${gameTitle(game)} prize ${index + 1}` }));
      if (on && prizes.length === 0) throw new ValidationError(`Type at least one prize to turn on the ${gameTitle(game)} prize pool.`);
      const games = rawGames(ctx);
      const current = getGameConfig(ctx.guildId).prizePools ?? {};
      games.prizePools = { ...Object.fromEntries(PRIZE_POOL_GAME_IDS.map((id) => [id, { enabled: Boolean(current[id]?.enabled), prizes: [...(current[id]?.prizes ?? [])] }])), [game]: { enabled: on, prizes: on ? prizes : prizes.length ? prizes : [...(current[game]?.prizes ?? [])] } };
      await save(ctx, games);
      return ctx.panel('game-setup');
    }

    if (action === 'itemspin') {
      // Explosives and tier 3 weapons are optional extras for the Item Spin prize pool.
      const games = rawGames(ctx);
      const current = games.itemSpin ?? {};
      if (scope === 'explosives' || scope === 'tier3') {
        games.itemSpin = { ...current, [scope]: current[scope] !== true };
        await save(ctx, games);
        return ctx.panel('game-setup');
      }
      return ctx.modal(
        modal({
          id: customId('setup', 'save-itemspin'),
          title: 'Item Spin price',
          fields: [{ id: 'price', label: 'Least a spin can cost (coins)', value: Number(current.minWager) || 500, required: true }],
        }),
      );
    }

    if (action === 'save-itemspin') {
      const price = parseIntStrict(ctx.option('price'), { min: 1, max: MAX_WAGER, label: 'spin price' });
      const games = rawGames(ctx);
      games.itemSpin = { ...(games.itemSpin ?? {}), minWager: price };
      await save(ctx, games);
      return ctx.panel('game-setup');
    }

    if (action === 'save-limits') {
      const min = parseIntStrict(ctx.option('min'), { min: 1, max: MAX_WAGER, label: 'minimum wager' });
      const max = parseIntStrict(ctx.option('max'), { min, max: MAX_WAGER, label: 'maximum wager' });
      const games = rawGames(ctx);
      games.minWager = min;
      games.maxWager = max;
      await save(ctx, games);
      return ctx.panel('game-setup');
    }

    return ctx.panel('game-setup');
  },
};

function rawGames(ctx) {
  const games = getGuildSettings(ctx.guildId).games ?? {};
  return { ...games, solo: { ...(games.solo ?? {}) }, multiplayer: { ...(games.multiplayer ?? {}) } };
}

async function save(ctx, games) {
  patchGuildSetting(ctx.guildId, 'games', games, { actorId: ctx.userId });
}

/** Every whole number in some text, however it was separated: "5000 / 2500", "5,000, 2,500", one per line. */
function amounts(text, limit = 50) {
  return (String(text ?? '').match(/\d[\d,_]*/g) ?? []).slice(0, limit).map((token) => Number(token.replace(/[,_]/g, '')));
}

function threeNumbers(text, label, max) {
  const found = amounts(text, 3);
  return Object.fromEntries(['first', 'second', 'third'].map((place, index) => [place, parseIntStrict(found[index] ?? 0, { min: 0, max, label: `${place} ${label}` })]));
}

const gameTitle = (id) => String(id).replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** "Bronze - 100 coins - 1 entry", one ticket per line. */
function parseTicketTiers(raw) {
  const lines = String(raw ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 1 || lines.length > 25) throw new ValidationError('Add 1 to 25 tickets, one per line, like "Bronze - 100 coins - 1 entry".');
  const ids = new Set();
  return lines.map((line, index) => {
    let parts = line.split(/\s*[:|–—]\s*|\s+-\s+/);
    if (parts.length === 1) {
      // "Bronze 100 1": the name is everything before the first number.
      const at = line.search(/\d/);
      parts = at > 0 ? [line.slice(0, at), line.slice(at)] : [line];
    }
    const label = (parts[0] ?? '').trim();
    const nums = amounts(parts.slice(1).join(' '), 2);
    if (!label || label.length > 40 || /^\d/.test(label)) throw new ValidationError(`Ticket ${index + 1} needs a name first, like "Bronze - 100 coins - 1 entry".`);
    if (nums.length < 1) throw new ValidationError(`Ticket "${label}" needs a price in coins.`);
    let id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || `tier-${index + 1}`;
    if (ids.has(id)) id = `${id.slice(0, 17)}-${index + 1}`;
    ids.add(id);
    return {
      id,
      label,
      cost: parseIntStrict(nums[0], { min: 1, max: MAX_WAGER, label: `${label} price` }),
      entries: parseIntStrict(nums[1] ?? 1, { min: 1, max: 100_000, label: `${label} entries` }),
    };
  });
}
