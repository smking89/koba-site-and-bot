import { ButtonStyle } from 'discord.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, row } from '../ui/components.js';
import { getLink } from '../db/repositories/links.js';
import { listServers } from '../db/repositories/servers.js';
import { getTeamForUser } from '../db/repositories/teams.js';
import { getHome, homeSettings } from '../services/homes-service.js';

const when = (at) => `<t:${Math.floor(Number(at) / 1000)}:R>`;

/** /home panel: where your homes are, the rules, and buttons to set or use them. */
export default {
  id: 'home',
  async render({ ctx, params }) {
    const settings = homeSettings(ctx.guildId);
    const link = getLink(ctx.guildId, ctx.userId);
    const team = getTeamForUser(ctx.guildId, ctx.userId);
    const servers = listServers(ctx.guildId).filter((server) => server.enabled);
    const lines = servers.map((server) => {
      const own = getHome(ctx.guildId, server.id, 'player', ctx.userId);
      const shared = team ? getHome(ctx.guildId, server.id, 'team', team.id) : null;
      return `**${server.label}**\nHome: ${own ? `saved ${when(own.set_at)}` : 'not set'}${settings.teamHomes && team ? ` · Team home: ${shared ? `saved ${when(shared.set_at)}` : 'not set'}` : ''}`;
    });
    const rules = [
      settings.cooldownMinutes ? `${settings.cooldownMinutes} min between teleports` : 'no cooldown',
      settings.combatLockEnabled && settings.combatLockMinutes ? `${settings.combatLockMinutes} min combat lock after a fight` : null,
    ].filter(Boolean).join(' · ');
    const inGame = settings.chatCommands ? `In game, type \`${settings.setCommand}\` or \`${settings.homeCommand}\`${settings.teamHomes ? `, or \`${settings.teamSetCommand}\` and \`${settings.teamHomeCommand}\` for your team` : ''}.` : '';
    const embed = buildEmbed({
      title: 'Home teleports',
      color: settings.enabled ? COLORS.success : COLORS.neutral,
      description: [
        params.notice ? `**${params.notice}**` : null,
        !settings.enabled ? 'Home teleports are switched off on this server.' : null,
        !link ? 'Link your console account first, so KOBAbot knows which player you are.' : `Playing as **${link.gamertag}**.`,
        'Stand where you want your home in game, then press **Set home**. Press **Go home** to teleport back.',
        inGame,
        rules ? `Rules: ${rules}.` : null,
      ].filter(Boolean).join('\n'),
      fields: lines.length ? [{ name: 'Your homes', value: lines.join('\n\n').slice(0, 1024) }] : [],
    });
    const off = !settings.enabled || !link;
    const teamOff = off || !settings.teamHomes || !team;
    return {
      embeds: [embed],
      components: [
        row(
          button({ id: customId('home', 'home'), label: 'Go home', style: ButtonStyle.Success, disabled: off }),
          button({ id: customId('home', 'set'), label: 'Set home', style: ButtonStyle.Primary, disabled: off }),
          button({ id: customId('home', 'refresh'), label: 'Refresh' }),
        ),
        ...(settings.teamHomes
          ? [row(
              button({ id: customId('home', 'team'), label: 'Team home', style: ButtonStyle.Success, disabled: teamOff }),
              button({ id: customId('home', 'setTeam'), label: 'Set team home', disabled: teamOff }),
            )]
          : []),
      ],
    };
  },
};
