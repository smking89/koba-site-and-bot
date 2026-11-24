import { ButtonStyle } from 'discord.js';
import { env } from '../config/env.js';
import { COLORS } from '../config/constants.js';
import { ValidationError } from '../core/errors.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, linkButton, modal, row } from '../ui/components.js';
import { listServers } from '../db/repositories/servers.js';
import {
  CONSOLES,
  EMOTE_WINDOW_MS,
  REGIONS,
  cancelAttempt,
  lookupByDiscord,
  quickLinkXbox,
  serverLabel,
  startAttempt,
} from '../services/link-flow.js';

const NAME = /^[\w .\-[\]]{2,32}$/;

/**
 * The /link start screen. When the player already signed in on the site with this Discord account
 * and linked Xbox there, it offers a one-click link for each verified gamertag.
 */
export function openLinkPanel(notice = null, profile = null) {
  const verified = profile?.xbox ?? [];
  const quick = verified.length > 0;
  return {
    embeds: [
      buildEmbed({
        title: 'Link your console account',
        color: COLORS.brand,
        description: [
          notice,
          quick
            ? `Your KOBA profile${profile.displayName ? ` (**${profile.displayName}**)` : ''} has a verified Xbox account. Press it below to link instantly. No in-game step needed.`
            : [
                '**Fastest:** sign in with Discord, link Xbox under **Link console** (quick chat, then the DM), and run `/link` again. It is one click after that.',
                '',
                '**Or verify in game:**',
                '**1.** Copy your **KOBAid** from your profile settings on the site.',
                '**2.** Choose your console below, join the server and send the quick chat the bot gives you.',
                '**3.** KOBAbot DMs you. Reply with your KOBAid to finish.',
              ].join('\n'),
        ]
          .filter(Boolean)
          .join('\n'),
        fields: quick
          ? []
          : [
              { name: 'Xbox', value: 'Enter your gamertag and server, then send the quick chat in game (10 minutes).', inline: true },
              { name: 'PlayStation', value: 'Enter your PSN, region, console and server, then send the quick chat in game (10 minutes).', inline: true },
            ],
      }),
    ],
    components: [
      ...(quick
        ? [row(...verified.map((entry) => button({ id: customId('link', 'quick', entry.xuid || entry.gamertag), label: `Link Xbox: ${entry.gamertag}`, style: ButtonStyle.Success })))]
        : []),
      row(
        button({ id: customId('link', 'xbox'), label: quick ? 'Other Xbox account' : 'Xbox', style: quick ? ButtonStyle.Secondary : ButtonStyle.Success }),
        button({ id: customId('link', 'psn'), label: 'PlayStation', style: quick ? ButtonStyle.Secondary : ButtonStyle.Primary }),
        linkButton({ label: quick ? 'My KOBA profile' : 'Sign in on KOBA', url: `${env.site.url.replace(/\/+$/, '')}/app/#/link` }),
      ),
    ],
  };
}

/** Builds the panel for this player, asking the site for their verified accounts first. */
export async function linkPanelFor(userId, notice = null) {
  return openLinkPanel(notice, await lookupByDiscord(userId));
}

/** The modal for a console that is verified in game: name, server, and for PlayStation region and console. */
function consoleModal(ctx, platform) {
  const servers = listServers(ctx.guildId).filter((server) => server.enabled !== 0);
  if (servers.length === 0) throw new ValidationError('No Rust server is connected to this Discord yet.');
  const serverField = { id: 'server', label: 'Server', type: 'select', placeholder: 'Choose the server you will join', options: servers.slice(0, 25).map((server) => ({ label: server.label, value: server.id })) };
  if (platform === 'xbox') {
    return modal({ id: customId('link', 'xbox'), title: 'Link Xbox', fields: [{ id: 'gamertag', label: 'Xbox gamertag (exact)', required: true, maxLength: 32 }, serverField] });
  }
  return modal({
    id: customId('link', 'psn'),
    title: 'Link PlayStation',
    fields: [
      { id: 'psn', label: 'PSN online ID (exact)', required: true, maxLength: 32 },
      { id: 'region', label: 'Region', type: 'select', placeholder: 'Choose your region', options: REGIONS.map((value) => ({ label: value, value })) },
      { id: 'console', label: 'Console', type: 'select', placeholder: 'PS5 or PS4', options: CONSOLES.map((value) => ({ label: value, value })) },
      serverField,
    ],
  });
}

const done = (title, description, color = COLORS.info) => ({ embeds: [buildEmbed({ title, description, color })], components: [] });

export default {
  id: 'link',
  access: 'player',
  async execute(ctx) {
    const [action, value] = ctx.args;

    if (action === 'quick') {
      await ctx.defer({ ephemeral: true });
      const result = await quickLinkXbox({ guildId: ctx.guildId, userId: ctx.userId, xuid: value });
      if (result.error) throw new ValidationError(result.error);
      return ctx.edit({
        embeds: [
          buildEmbed({
            title: 'Account linked',
            color: COLORS.success,
            fields: [
              { name: 'Platform', value: 'Xbox (verified by Xbox sign-in)', inline: true },
              { name: 'Gamertag', value: result.link.gamertag, inline: true },
              { name: 'KOBAid', value: result.profile.kobaId, inline: true },
            ],
            footer: 'Killfeed attribution and playtime rewards are now active',
          }),
        ],
        components: [],
      });
    }

    if ((action === 'xbox' || action === 'psn') && !ctx.isModal) return ctx.modal(consoleModal(ctx, action));

    if (action === 'cancel') {
      cancelAttempt(ctx.userId);
      return ctx.update(done('Link cancelled', 'Run `/link` whenever you want to try again.'));
    }

    if ((action === 'xbox' || action === 'psn') && ctx.isModal) {
      await ctx.defer({ ephemeral: true });
      const xbox = action === 'xbox';
      const gamertag = String(ctx.option(xbox ? 'gamertag' : 'psn') ?? '').trim();
      const region = xbox ? null : String(ctx.option('region') ?? '');
      const consoleType = xbox ? null : String(ctx.option('console') ?? '');
      const serverId = String(ctx.option('server') ?? '');
      if (!NAME.test(gamertag)) throw new ValidationError(`That ${xbox ? 'gamertag' : 'PSN ID'} contains unsupported characters.`);
      if (!xbox && (!REGIONS.includes(region) || !CONSOLES.includes(consoleType))) throw new ValidationError('Choose a region and console.');
      if (!listServers(ctx.guildId).some((server) => server.id === serverId)) throw new ValidationError('Choose one of this Discord\'s servers.');

      const started = startAttempt({ guildId: ctx.guildId, userId: ctx.userId, platform: xbox ? 'xbox' : 'playstation', gamertag, region, console: consoleType, serverId });
      if (started.error) throw new ValidationError(started.error);

      const expires = Math.floor((Date.now() + EMOTE_WINDOW_MS) / 1000);
      return ctx.edit({
        embeds: [
          buildEmbed({
            title: 'Verify in game',
            color: COLORS.warning,
            description: [
              `Join **${serverLabel(serverId)}** as **${gamertag}**.`,
              `Open the quick chat wheel and send **${started.attempt.emote}**.`,
              '',
              `You have until <t:${expires}:t> (<t:${expires}:R>). KOBAbot sees it by itself and then DMs you for your KOBAid. Keep your DMs open.`,
            ].join('\n'),
          }),
        ],
        components: [row(button({ id: customId('link', 'cancel'), label: 'Cancel', style: ButtonStyle.Secondary }))],
      });
    }

    return ctx.reply(await linkPanelFor(ctx.userId), { ephemeral: true });
  },
};
