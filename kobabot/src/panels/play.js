import { ButtonStyle } from 'discord.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, navRow, row, stringSelect } from '../ui/components.js';
import { balances } from '../services/economy-service.js';
import { formatCoins } from '../utils/format.js';
import { getGameConfig } from '../services/games/game-config.js';
import { blackjackView } from '../ui/game-views.js';
import { networkServers } from '../services/partner-network.js';
import { getJackpot } from '../services/jackpot-service.js';
import { CORE_MULTIPLAYER_GAMES, CORE_SOLO_GAMES } from '../config/plans.js';
import { guildPlan } from '../services/plan-service.js';

export const GAME_CATALOG = Object.freeze([
  { id: 'blackjack', label: 'Blackjack', blurb: 'Beat the dealer. Naturals pay 3:2.' },
  { id: 'colour-clash', label: 'Colour Clash', blurb: 'Match the colour or the number and race the house bot to an empty hand.' },
  { id: 'dice', label: 'Dice', blurb: 'Under, over or exactly 7 on two dice.' },
  { id: 'slots', label: 'Treasure Slots', blurb: 'Match three relics for up to 100x.' },
  { id: 'wheel', label: 'Spin Wheel', blurb: 'Spin the wheel. Stop on 2x or more to win.' },
  { id: 'tower', label: 'Tower Climb', blurb: 'Climb floors or cash out before you fall.' },
  { id: 'mines', label: 'Mines', blurb: 'Reveal safe tiles and cash out before a mine.' },
  { id: 'crash', label: 'KOBA Crash', blurb: 'Cash out before the rocket crashes.' },
  { id: 'plinko', label: 'Plinko', blurb: 'Drop the ball for multipliers up to 18x.' },
  { id: 'roulette', label: 'Roulette', blurb: 'Pick red, black or a number. Win if the wheel stops on it.' },
  { id: 'lootbox', label: 'Lucky Boxes', blurb: 'Pick Bronze, Silver or Gold. Each box has its own loot table.' },
  { id: 'itemspin', label: 'Item Spin', blurb: 'Spin the reel and win a real Rust item.' },
  { id: 'defuse', label: 'The Defuse Wire', blurb: 'Cut a wire on the bomb — clip safe, double your pot, or blow it all.' },
  { id: 'minefield', label: 'The Grid Minefield', blurb: 'Reveal cells on a 6x6 grid — stars grow your payout, but 3 hidden traps lurk.' },
  { id: 'ticket', label: 'The Ticket Jackpot', blurb: 'Buy raffle tickets to win the pool — odds scale with entries.' },
  { id: 'range', label: 'The Target Range', blurb: 'Pick a weapon and fire at the range — each hit builds a score multiple.' },
  { id: 'scratch-radiation', label: 'Radiation Rush', blurb: 'Scratch a 3x3 card — find three hazmat tokens before the card runs out.' },
  { id: 'scratch-voltage', label: 'High-Voltage Grid', blurb: 'Match three overclock cores on the neon grid for up to 10x.' },
  { id: 'scratch-royal', label: 'The Royal Vault', blurb: 'Crack the vault for three imperial crown marks and a huge multiplier.' },
  { id: 'scratch-scrap', label: 'The Scrap Pile', blurb: 'Dig three salvaged pickaxes out of the outpost scrap.' },
]);

export const MULTIPLAYER_CATALOG = Object.freeze([
  { id: 'dice', label: 'Dice Duel', blurb: 'Roll highest to take the pot.' },
  { id: 'coinflip', label: 'Coin Flip', blurb: 'Pick heads or tails against a friend.' },
]);

const ADMIN = 'admin';
const MODE_LABEL = { solo: 'Solo', multiplayer: 'Multiplayer' };

function planAllowsSolo(plan, gameId) {
  return plan.features.fullGames || CORE_SOLO_GAMES.includes(gameId);
}

function planAllowsMultiplayer(plan, gameId) {
  return plan.features.fullGames || CORE_MULTIPLAYER_GAMES.includes(gameId);
}

/** /play: choose mode → server → game. */
export default {
  id: 'play',
  async render({ ctx, params = {} }) {
    if (params.game && params.sessionId) {
      // Rendered by the game component after an action; avoids duplicating views.
      return null;
    }

    const mode = params.mode === 'multiplayer' ? 'multiplayer' : params.mode === 'solo' ? 'solo' : null;
    const servers = networkServers(ctx.guildId);
    const selectedServer = params.serverId && params.serverId !== 'none' ? servers.find((entry) => entry.id === params.serverId) ?? null : null;
    // A server is never required: with none connected the server step is skipped and the session uses the global wallet.
    const hasServer = (params.serverId !== undefined && params.serverId !== null) || servers.length === 0;
    const config = getGameConfig(ctx.guildId);
    const account = balances(ctx.guildId, ctx.userId);
    const isAdmin = Boolean(ctx.grants?.has?.(ADMIN));
    const jackpot = getJackpot(ctx.guildId);
    const plan = guildPlan(ctx.guildId);
    const jackpotEnabled = plan.features.jackpot;

    const baseFooter = `Wallet: ${formatCoins(account.wallet, account.currency)} · wagers ${formatCoins(config.minWager)}–${formatCoins(config.maxWager)} · Jackpot ${formatCoins(jackpot.balance)}`;
    const activePrizePools = Object.entries(config.prizePools).filter(([, pool]) => pool.enabled && pool.prizes.length > 0);
    const gameLabels = Object.fromEntries([...GAME_CATALOG, ...MULTIPLAYER_CATALOG].map((game) => [game.id, game.label]));
    const prizePoolSummary = activePrizePools.length
      ? activePrizePools.map(([id, pool]) => `**${gameLabels[id] ?? id}** · ${pool.prizes.length} prize(s)`).join(' · ')
      : 'None configured (optional) · enable one from Game Setup';

    if (!mode) {
      const enabledSolo = GAME_CATALOG.filter((game) => config.solo[game.id] !== false);
      const enabledMulti = MULTIPLAYER_CATALOG.filter((game) => config.multiplayer[game.id] !== false);
      const soloOpen = enabledSolo.filter((game) => planAllowsSolo(plan, game.id)).length;
      const multiOpen = enabledMulti.filter((game) => planAllowsMultiplayer(plan, game.id)).length;
      return {
        embeds: [
          buildEmbed({
            title: 'Games & Casino',
            color: config.enabled ? COLORS.brand : COLORS.warning,
            description:
              'Step 1 of 3: choose **Solo** (you against the house) or **Multiplayer** (challenge another player). Then pick a server and a game.',
            fields: [
              { name: 'Solo', value: `${enabledSolo.length} games${soloOpen < enabledSolo.length ? ` · ${soloOpen} open on the ${plan.label} plan` : ''}`, inline: true },
              { name: 'Multiplayer', value: `${enabledMulti.length} games${multiOpen < enabledMulti.length ? ` · ${multiOpen} open on the ${plan.label} plan` : ''}`, inline: true },
              { name: 'Wager range', value: `${formatCoins(config.minWager)}–${formatCoins(config.maxWager)}`, inline: true },
              { name: 'Casino status', value: config.enabled ? 'Open' : 'Closed', inline: true },
              { name: 'Game prize pools', value: prizePoolSummary, inline: false },
            ],
            footer: baseFooter,
          }),
        ],
        components: [
          row(
            button({ id: customId('play', 'mode', 'solo'), label: 'Solo', style: ButtonStyle.Primary, disabled: !config.enabled }),
            button({ id: customId('play', 'mode', 'multiplayer'), label: 'Multiplayer', style: ButtonStyle.Primary, disabled: !config.enabled }),
            jackpotEnabled ? button({ id: customId('play', 'jackpot'), label: 'Jackpot' }) : null,
          ),
          row(
            isAdmin ? button({ id: customId('setup', 'open'), label: 'Configure' }) : null,
            isAdmin ? button({ id: customId('setup', 'quick'), label: 'Quick Setup', style: ButtonStyle.Primary }) : null,
            isAdmin ? button({ id: customId('setup', 'reset'), label: 'Reset', style: ButtonStyle.Danger }) : null,
          ),
          navRow({ refreshArgs: ['play'] }),
        ].filter((entry) => entry.components.length > 0),
      };
    }

    if (!hasServer) {
      const serverOptions = servers.slice(0, 24).map((server) => ({
        label: server.displayLabel.slice(0, 100),
        value: server.id,
        description: `${server.host}:${server.port} · ${server.enabled ? 'enabled' : 'disabled'}`,
      }));
      serverOptions.push({
        label: servers.length ? 'No server / global wallet' : 'No server linked',
        value: 'none',
        description: servers.length ? 'Play without tying this session to a server' : 'Add a server later from /server manage',
      });

      return {
        embeds: [
          buildEmbed({
            title: `KOBA Casino · ${MODE_LABEL[mode]}`,
            color: config.enabled ? COLORS.brand : COLORS.warning,
            description: 'Step 2 of 3: choose the server this session belongs to from the menu, then pick a game.',
            fields: [
              { name: 'Servers available', value: String(servers.length), inline: true },
              { name: 'Server required?', value: 'No — global wallet is always available.', inline: true },
            ],
            footer: baseFooter,
          }),
        ],
        components: [
          row(
            stringSelect({
              id: customId('play', 'select-server', mode),
              placeholder: 'Choose a server',
              options: serverOptions,
            }),
          ),
          row(
            button({ id: customId('play', 'reset'), label: 'Change mode' }),
            jackpotEnabled ? button({ id: customId('play', 'jackpot'), label: 'Jackpot' }) : null,
            isAdmin ? button({ id: customId('setup', 'open'), label: 'Game Setup' }) : null,
          ),
          navRow({ refreshArgs: ['play'] }),
        ].filter((entry) => entry.components.length > 0),
      };
    }

    const modeEnabled = mode === 'solo' ? config.soloEnabled : config.multiplayerEnabled;
    const games = (
      mode === 'solo'
        ? GAME_CATALOG.filter((game) => config.solo[game.id] !== false)
        : MULTIPLAYER_CATALOG.filter((game) => config.multiplayer[game.id] !== false)
    ).map((game) => ({
      ...game,
      locked: !(mode === 'solo' ? planAllowsSolo(plan, game.id) : planAllowsMultiplayer(plan, game.id)),
    }));

    let description;
    if (!config.enabled) {
      description = 'The casino is closed right now. An administrator can reopen it from **Game Setup**.';
    } else if (!modeEnabled) {
      description =
        mode === 'solo'
          ? 'Solo games are disabled by an administrator. Switch to Multiplayer or open Game Setup.'
          : 'Multiplayer challenges are disabled by an administrator. Switch to Solo or open Game Setup.';
    } else if (games.length === 0) {
      description = 'No games are enabled in this mode yet. An administrator can enable them from **Game Setup**.';
    } else if (mode === 'solo') {
      description = 'Step 3 of 3: pick a game, set a wager and play with buttons. Every payout is settled instantly against your wallet.';
    } else {
      description = 'Step 3 of 3: pick a game, choose an opponent and wager. Both stakes are escrowed, and the winner takes the pot.';
    }

    const fields = games.length
      ? games.map((game) => ({ name: game.locked ? `${game.label} (locked)` : game.label, value: game.locked ? `Pro plan · ${game.blurb}` : game.blurb, inline: true }))
      : [{ name: 'Games', value: 'None enabled', inline: true }];

    const controls = [];
    if (config.enabled && modeEnabled && games.length > 0) {
      controls.push(
        row(
          stringSelect({
            id: customId('play', 'select-game', mode, params.serverId),
            placeholder: 'Choose a game',
            options: games.slice(0, 25).map((game) => ({
              label: game.label,
              value: game.id,
              description: (game.locked ? 'Pro plan · ' : '') + game.blurb,
            })),
          }),
        ),
      );
    }

    controls.push(
      row(
        button({ id: customId('play', 'change-server', mode), label: 'Change server' }),
        button({ id: customId('play', 'jackpot'), label: 'Jackpot' }),
        button({ id: customId('play', 'reset'), label: 'Change mode' }),
        isAdmin ? button({ id: customId('setup', 'open'), label: 'Game Setup' }) : null,
      ),
      navRow({ refreshArgs: ['play'] }),
    );

    return {
      embeds: [
        buildEmbed({
          title: `KOBA Casino · ${MODE_LABEL[mode]}`,
          color: config.enabled && modeEnabled ? COLORS.brand : COLORS.warning,
          description,
          fields: [
            { name: 'Server', value: selectedServer ? selectedServer.displayLabel : 'Global wallet', inline: true },
            ...fields,
          ],
          footer: baseFooter,
        }),
      ],
      components: controls.filter((entry) => entry.components.length > 0),
    };
  },
};

export { blackjackView };
