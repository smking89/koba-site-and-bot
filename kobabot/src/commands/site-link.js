import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { ValidationError } from '../core/errors.js';
import { claimLinkCode } from '../services/bridge-server.js';
import { buildEmbed } from '../ui/embeds.js';
import { COLORS } from '../config/constants.js';

export default {
  data: new SlashCommandBuilder()
    .setName('site-link')
    .setDescription('Connect this server to your koba.games business dashboard.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addStringOption((option) => option.setName('code').setDescription('The code shown on koba.games → Business → Discord').setRequired(true).setMaxLength(16)),
  access: 'player',
  async execute(ctx) {
    if (!ctx.interaction?.memberPermissions?.has?.(PermissionFlagsBits.ManageGuild)) {
      throw new ValidationError('You need the Manage Server permission to link this server.');
    }
    const ok = claimLinkCode(ctx.option('code'), { guildId: ctx.guildId, userId: ctx.userId });
    if (!ok) throw new ValidationError('That code is wrong, already used or expired. Make a new one on koba.games.');
    await ctx.reply({
      embeds: [buildEmbed({ title: 'Server linked', description: 'Go back to koba.games: your dashboard will pick this server up in a moment.', color: COLORS.success })],
      flags: MessageFlags.Ephemeral,
    });
  },
};
