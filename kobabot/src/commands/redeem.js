import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { formatCoins } from '../utils/format.js';
import { getLink } from '../db/repositories/links.js';
import { provideKit } from '../services/kit-service.js';
import { redeemVoucher } from '../services/voucher-codes.js';

export default {
  data: new SlashCommandBuilder()
    .setName('redeem')
    .setDescription('Redeem a voucher code for coins, a role or a kit.')
    .setDMPermission(false)
    .addStringOption((option) => option.setName('code').setDescription('The voucher code').setRequired(true).setMaxLength(40)),
  access: 'player',
  defer: 'ephemeral',
  async execute(ctx) {
    const result = redeemVoucher({ guildId: ctx.guildId, userId: ctx.userId, code: ctx.option('code') });
    const got = [];
    if (result.coins > 0) got.push(formatCoins(result.coins));
    if (result.roleId) {
      try {
        const member = await ctx.guild.members.fetch(ctx.userId);
        if (!member.roles.cache.has(result.roleId)) await member.roles.add(result.roleId);
        got.push(`<@&${result.roleId}>`);
      } catch {
        got.push('a role (ask staff to add it: the bot could not)');
      }
    }
    if (result.kit) {
      try {
        await provideKit({ guildId: ctx.guildId, userId: ctx.userId, kit: { name: result.kit, price: 0 }, gamertag: getLink(ctx.guildId, ctx.userId)?.gamertag ?? null });
        got.push(`the **${result.kit}** kit`);
      } catch {
        got.push(`the **${result.kit}** kit (queued)`);
      }
    }
    await ctx.edit({ embeds: [buildEmbed({ title: 'Voucher redeemed', description: `You received ${got.join(' · ')}.`, color: COLORS.success })] });
  },
};

export { MessageFlags };
