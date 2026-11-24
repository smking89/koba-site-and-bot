import { ButtonStyle } from 'discord.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, linkButton, navRow, roleSelect, row, stringSelect } from '../ui/components.js';
import { truncate } from '../utils/format.js';
import { listServers } from '../db/repositories/servers.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { botMember } from '../services/channel-wiring.js';
import { permissionInviteUrl } from '../services/health-service.js';
import { LAYOUTS, STYLES, canBuild, layoutById, previewSetup, setupState, styleById } from '../services/setup-service.js';
import { healthButtons, healthColor, healthLines, healthSummary } from './doctor.js';

export const SETUP_STEPS = Object.freeze(['start', 'server', 'layout', 'style', 'staff', 'review']);
const go = (step, label, style = ButtonStyle.Secondary) => button({ id: customId('wizard', 'step', step), label, style });
const steps = (step) => {
  const at = SETUP_STEPS.indexOf(step);
  return row(at > 0 ? go(SETUP_STEPS[at - 1], 'Back') : null, go(SETUP_STEPS[at + 1], 'Next', ButtonStyle.Success));
};

const VIEWS = {
  async start({ ctx }) {
    const ready = canBuild(await botMember(ctx.guild));
    return {
      title: 'Set up KOBAbot',
      color: COLORS.brand,
      text: [
        'Five short steps: your game server, channels, play style, staff role, then a review. Nothing changes until you press **Apply**, and nothing is ever deleted.',
        ready ? null : '**First:** I need **Manage Channels** and **Manage Roles** to build things. Press **Update permissions**, then come back.',
      ],
      rows: [row(go('server', 'Start', ButtonStyle.Success), ready ? null : linkButton({ label: 'Update permissions', url: permissionInviteUrl(ctx.guildId) }), button({ id: customId('doctor', 'check'), label: 'Check my server' }))],
    };
  },
  async server({ ctx, state }) {
    const servers = listServers(ctx.guildId);
    return {
      title: 'Step 1 of 5 · Game server',
      text: [
        servers.length > 0 ? `Connected to this Discord:\n${servers.slice(0, 10).map((server) => `**${server.label}** · \`${server.host}:${server.port}\``).join('\n')}` : 'Add your Rust Console server. You need its host or IP, RCON port and RCON password, which your server provider shows. I test them before saving.',
        'You can skip this and add it later.',
      ],
      rows: [
        row(
          button({ id: customId('wizard', 'server', 'new', 'setup'), label: servers.length > 0 ? 'Add another server' : 'Add game server', style: servers.length > 0 ? ButtonStyle.Secondary : ButtonStyle.Success }),
          state.tested ? button({ id: customId('wizard', 'saveanyway'), label: 'Save anyway' }) : null,
        ),
        steps('server'),
      ],
    };
  },
  async layout({ state }) {
    return {
      title: 'Step 2 of 5 · Channels',
      text: [LAYOUTS.map((entry) => `**${entry.label}** · ${entry.description}`).join('\n'), 'Channels and roles you already have are reused, never renamed or removed.'],
      rows: [
        row(stringSelect({ id: customId('wizard', 'layout'), placeholder: 'Choose a layout', options: LAYOUTS.map((entry) => ({ label: entry.label, value: entry.id, description: entry.description, default: entry.id === state.layout })) })),
        steps('layout'),
      ],
    };
  },
  async style({ state }) {
    return {
      title: 'Step 3 of 5 · Play style',
      text: [STYLES.map((entry) => `**${entry.label}** · ${entry.description}`).join('\n'), 'The review shows every value that would change.'],
      rows: [
        row(stringSelect({ id: customId('wizard', 'style'), placeholder: 'Choose a play style', options: STYLES.map((entry) => ({ label: entry.label, value: entry.id, description: entry.description, default: entry.id === state.style })) })),
        steps('style'),
      ],
    };
  },
  async staff({ ctx, state }) {
    const current = getGuildSettings(ctx.guildId).access?.staffRoleIds ?? [];
    return {
      title: 'Step 4 of 5 · Staff role',
      text: [
        state.staffRoleId ? `Chosen: <@&${state.staffRoleId}>` : current.length > 0 ? `Already set: ${current.slice(0, 10).map((id) => `<@&${id}>`).join(', ')}` : 'Choose the role your staff have. Everyone with it can use the staff tools: tickets, moderation and reports.',
        'You can skip this.',
      ],
      rows: [
        row(roleSelect({ id: customId('wizard', 'staff'), placeholder: 'Choose your staff role', min: 1, max: 1 })),
        row(state.staffRoleId ? button({ id: customId('wizard', 'staffclear'), label: 'Clear choice' }) : null),
        steps('staff'),
      ],
    };
  },
  async review({ ctx, state }) {
    const preview = previewSetup(ctx.guild, state);
    const { adds } = preview;
    return {
      title: 'Step 5 of 5 · Review',
      text: [
        `**Channels:** ${layoutById(state.layout).label}${state.layout === 'keep' ? '' : ` · adds ${adds.roles} roles, ${adds.categories} categories, ${adds.channels} channels`}`,
        '**Feeds:** connect the killfeed, staff log and other feeds to matching channels, and make the killfeed and staff log if they are missing.',
        '**Panels:** post the control panel and the account link panel if they are missing.',
        `**Play style:** ${styleById(state.style).label}${preview.changes.length > 0 ? `\n${preview.changes.map((change) => change.text).join('\n')}` : ' · no settings change'}`,
        `**Staff role:** ${state.staffRoleId ? `<@&${state.staffRoleId}>` : 'no change'}`,
      ],
      rows: [row(go('staff', 'Back'), button({ id: customId('wizard', 'apply'), label: 'Apply', style: ButtonStyle.Success }), button({ id: customId('wizard', 'restart'), label: 'Start over' }))],
    };
  },
  async done({ ctx, state }) {
    const result = state.result;
    if (!result) return VIEWS.start({ ctx, state });
    return {
      title: 'Setup finished',
      color: healthColor(result.health),
      text: [
        result.done.join('\n'),
        result.problems.length > 0 ? `**Could not do:**\n${truncate(result.problems.slice(0, 6).join('\n'), 900)}${result.problems.length > 6 ? `\nand ${result.problems.length - 6} more` : ''}` : null,
        `**${healthSummary(result.health)}**`,
        truncate(healthLines(result.health), 1800),
      ],
      rows: [
        ...healthButtons(result.health, ctx.guildId, 'doctor'),
        row(button({ id: customId('doctor', 'check'), label: 'Check again' }), result.changes.length > 0 ? button({ id: customId('wizard', 'undo'), label: 'Undo settings' }) : null),
      ],
    };
  },
};

/** /setup: the guided wizard. */
export default {
  id: 'setup',
  async render({ ctx, params = {} }) {
    const step = VIEWS[params.step] ? params.step : 'start';
    const state = setupState(ctx.guildId, ctx.userId);
    const view = await VIEWS[step]({ ctx, state });
    return {
      embeds: [buildEmbed({ title: view.title, color: view.color ?? COLORS.brand, description: truncate([params.notice ? `**${params.notice}**` : null, ...view.text].filter(Boolean).join('\n\n'), 4000) })],
      components: [...view.rows, navRow({ showRefresh: false })],
    };
  },
};
