import { idOf } from '../utils/parse.js';
import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { registry } from '../core/registry.js';
import { ACCESS_LABELS, hasAccess, resolveGrants } from '../core/permissions.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { getTeamForUser } from '../db/repositories/teams.js';
import { ValidationError } from '../core/errors.js';
import { buildEmbed } from '../ui/embeds.js';
import { COLORS } from '../config/constants.js';
import { truncate } from '../utils/format.js';

const LADDER = ['player', 'team', 'staff', 'admin', 'restricted', 'developer'];

const FIELD_MAX = 1000;
const PAGE_MAX = 4800;

/** Split lines into chunks that each fit one embed field. */
export function chunkLines(lines, max = FIELD_MAX) {
  const chunks = [];
  let current = '';
  for (const raw of lines) {
    const line = truncate(raw, max);
    if (current && current.length + 1 + line.length > max) {
      chunks.push(current);
      current = line;
    } else {
      current = current ? `${current}\n${line}` : line;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Group fields into pages that stay inside Discord's 25-field / 6000-character embed limits. */
export function paginateFields(fields, pageMax = PAGE_MAX) {
  const pages = [];
  let page = [];
  let size = 0;
  for (const field of fields) {
    const cost = field.name.length + field.value.length;
    if (page.length > 0 && (page.length >= 25 || size + cost > pageMax)) {
      pages.push(page);
      page = [];
      size = 0;
    }
    page.push(field);
    size += cost;
  }
  if (page.length > 0) pages.push(page);
  return pages;
}


/** Lists every command the selected member's roles can actually run. */
export default {
  data: new SlashCommandBuilder()
    .setName('commands')
    .setDescription('List every command your roles can use.')
    .setDMPermission(false)
    .addUserOption((option) =>
      option.setName('member').setDescription('Staff only: preview another member\'s available commands').setRequired(false),
    ),
  access: 'player',
  defer: 'ephemeral',
  async execute(ctx) {
    const targetId = idOf(ctx.option('member')) ?? ctx.userId;
    const self = targetId === ctx.userId;

    if (!self && !ctx.grants?.has?.('staff')) {
      throw new ValidationError('Only staff can preview another member\'s commands.');
    }

    const member = self ? ctx.member : await ctx.guild.members.fetch(targetId).catch(() => null);
    if (!member) throw new ValidationError('That member is no longer in this server.');

    const guildConfig = ctx.guildConfig ?? getGuildSettings(ctx.guildId) ?? null;
    const inTeam = self ? Boolean(ctx.team) : Boolean(getTeamForUser(ctx.guildId, member.id));
    const grants = self && ctx.grants ? ctx.grants : resolveGrants({ member, guild: ctx.guild, guildConfig, inTeam });

    const byTier = new Map();
    for (const command of registry.commands.values()) {
      if (command.name === 'commands') continue;

      const subcommands = command.subcommands ? [...command.subcommands.values()].filter((sub) => hasAccess(grants, sub.access)) : [];
      if (!hasAccess(grants, command.access) && subcommands.length === 0) continue;

      const tier = command.access ?? 'player';
      const lines = byTier.get(tier) ?? [];
      const description = truncate(String(command.data?.description ?? ''), 90);
      if (subcommands.length > 0) {
        lines.push(`\`/${command.name}\`${description ? ` — ${description}` : ''}\n↳ ${subcommands.map((sub) => `**${sub.name}**`).join(', ')}`);
      } else {
        lines.push(`\`/${command.name}\`${description ? ` — ${description}` : ''}`);
      }
      byTier.set(tier, lines);
    }

    const orderedTiers = [...byTier.keys()].sort((a, b) => LADDER.indexOf(a) - LADDER.indexOf(b));
    const fields = orderedTiers.flatMap((tier) =>
      chunkLines(byTier.get(tier)).map((value, index) => ({
        name: `${ACCESS_LABELS[tier] ?? tier}${index > 0 ? ' (cont.)' : ''}`,
        value,
      })),
    );

    fields.push({
      name: 'Your access',
      value: [...LADDER, 'official'].filter((tier) => grants.has(tier)).map((tier) => ACCESS_LABELS[tier] ?? tier).join(' · ') || 'Player',
    });

    const allFields = fields.length > 0 ? fields : [{ name: 'No commands', value: 'No commands are available for this member.' }];
    const pages = paginateFields(allFields);
    const baseTitle = `Commands for ${member.user?.username ?? member.displayName ?? 'this member'}`;
    const intro = self
      ? 'Only commands your current roles unlock are listed. Staff-only tools stay hidden.'
      : `Showing the commands **${member.user?.username ?? 'this member'}** can use from their current roles.`;
    const embeds = pages.map((pageFields, index) =>
      buildEmbed({
        title: pages.length > 1 ? `${baseTitle} (${index + 1}/${pages.length})` : baseTitle,
        color: COLORS.brand,
        description: index === 0 ? intro : null,
        fields: pageFields,
        footer: self ? 'Tip: /commands member:<user> lets staff check another role set' : 'Staff preview',
      }),
    );

    // Discord allows 6000 characters per message, so long lists continue in follow-up messages.
    const first = await ctx.reply({ embeds: [embeds[0]], flags: MessageFlags.Ephemeral });
    for (const embed of embeds.slice(1)) {
      await ctx.followUp({ embeds: [embed] }, { ephemeral: true });
    }
    return first;
  },
};
