import { ButtonStyle } from 'discord.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, linkButton, navRow, row } from '../ui/components.js';
import { truncate } from '../utils/format.js';
import { permissionInviteUrl } from '../services/health-service.js';

const WORD = { ok: 'OK', warn: 'Check', fail: 'Fix' };
const ORDER = { fail: 0, warn: 1, ok: 2 };

export const healthColor = (report) => (report.fail > 0 ? COLORS.danger : report.warn > 0 ? COLORS.warning : COLORS.success);
export const healthSummary = (report) =>
  report.fail > 0
    ? `${report.fail} thing${report.fail === 1 ? ' needs' : 's need'} fixing${report.warn > 0 ? `, ${report.warn} to check` : ''}.`
    : report.warn > 0
      ? `Working, with ${report.warn} thing${report.warn === 1 ? '' : 's'} to check.`
      : 'Everything is working.';

/** Problems first, one line each; what already works is a single line at the end. */
export function healthLines(report) {
  const sorted = [...report.checks].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const open = sorted.filter((check) => check.status !== 'ok').map((check) => `**${WORD[check.status]} · ${check.label}**\n${check.detail}`);
  const fine = sorted.filter((check) => check.status === 'ok').map((check) => check.label);
  return truncate([...open, ...(fine.length > 0 ? [`**OK:** ${fine.join(', ')}`] : [])].join('\n\n'), 3800);
}

/** Up to eight fix buttons plus the permission link, in two rows. */
export function healthButtons(report, guildId, back = 'doctor') {
  const open = report.checks.filter((check) => check.status !== 'ok');
  const fixes = open.filter((check) => check.fix).map((check) => button({ id: customId('doctor', 'fix', check.fix.id), label: check.fix.label, style: ButtonStyle.Success }));
  const edits = open.filter((check) => check.edit && check.serverId).map((check) => button({ id: customId('wizard', 'server', check.serverId, back), label: `Edit ${check.label}`.slice(0, 80) }));
  if (open.some((check) => check.id === 'server-none')) edits.unshift(button({ id: customId('wizard', 'server', 'new', back), label: 'Add game server', style: ButtonStyle.Success }));
  if (open.some((check) => check.invite)) edits.push(linkButton({ label: 'Update permissions', url: permissionInviteUrl(guildId) }));
  if (open.some((check) => check.id === 'staff-role')) edits.push(button({ id: customId('wizard', 'step', 'staff'), label: 'Choose staff role' }));
  const all = [...fixes, ...edits].slice(0, 10);
  return [row(...all.slice(0, 5)), row(...all.slice(5))];
}

/** /doctor: what works, what does not, and a button for each thing the bot can fix itself. */
export default {
  id: 'doctor',
  async render({ ctx, params = {} }) {
    const { report = null, notice = null } = params;
    const again = button({ id: customId('doctor', 'check'), label: report ? 'Check again' : 'Check now', style: report ? ButtonStyle.Secondary : ButtonStyle.Success });
    if (!report) {
      return {
        embeds: [buildEmbed({ title: 'Server check', color: COLORS.brand, description: [notice, 'Checks my permissions, your game servers, feed channels, panels, roles and the KOBA site, and fixes what it can.'].filter(Boolean).join('\n\n') })],
        components: [row(again), navRow({ showRefresh: false })],
      };
    }
    return {
      embeds: [buildEmbed({ title: 'Server check', color: healthColor(report), description: truncate([notice, `**${healthSummary(report)}**`, healthLines(report)].filter(Boolean).join('\n\n'), 4000), footer: 'Fixes never delete anything' })],
      components: [...healthButtons(report, ctx.guildId), row(again, button({ id: customId('wizard', 'step', 'start'), label: 'Open setup' })), navRow({ showRefresh: false })],
    };
  },
};
