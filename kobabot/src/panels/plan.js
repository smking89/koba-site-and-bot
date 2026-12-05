import { ButtonStyle } from 'discord.js';
import { env } from '../config/env.js';
import { getGuild, getGuildSettings } from '../db/repositories/guilds.js';
import { EXTRA_SERVER_PRICING, PLAN_CATALOG, normalizePlanId } from '../config/plans.js';
import { guildPlan, seatSummary } from '../services/plan-service.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, linkButton, navRow, row, stringSelect } from '../ui/components.js';
import { relativeTimestamp } from '../utils/format.js';

/** Self-serve subscription seats for the server owner. */
export default {
  id: 'plan',
  async render({ ctx, params = {} }) {
    const settings = getGuildSettings(ctx.guildId);
    const config = settings.checkout ?? {};
    const guild = getGuild(ctx.guildId);
    const summary = seatSummary(ctx.userId);
    const current = guildPlan(ctx.guildId);
    const isOwner = ctx.guild?.ownerId === ctx.userId;
    const attachedToYou = guild?.plan_owner_id === ctx.userId && current.id !== 'basic';
    const canManage = isOwner || attachedToYou;
    const others = summary.seats.filter((seat) => String(seat.id) !== String(ctx.guildId));

    const membershipLine = summary.active
      ? `**${summary.label}**${summary.lifetime ? ' · lifetime' : summary.expiresAt ? ` · ends ${relativeTimestamp(summary.expiresAt, 'R')}` : ''}`
      : 'No active membership. Plans are sold on koba.games, and the KOBA team can grant a Pro or Max trial.';
    const includedSeats = summary.membership ? Math.max(1, Number(summary.membership.server_limit) || 0) : 0;
    const seatLine = summary.active
      ? `**${summary.used}/${summary.seatLimit}** in use${summary.used < summary.seatLimit ? ` · ${summary.seatLimit - summary.used} available` : ' · all seats used'}\n${includedSeats} included with your plan`
      : 'No seats until a Pro or Max membership is active.';
    const attachedLine = summary.seats.length
      ? summary.seats
          .map((seat) => {
            const label = PLAN_CATALOG[normalizePlanId(seat.plan)]?.label ?? seat.plan;
            const here = String(seat.id) === String(ctx.guildId) ? ' · this server' : '';
            return `• **${seat.name || 'Unnamed server'}** (\`${seat.id}\`) · ${label}${here}`;
          })
          .join('\n')
      : 'No servers attached yet.';
    const currentLine = `**${current.label}**${current.trial ? ' trial' : ''}${attachedToYou ? ' · using one of your seats' : ''}`;

    const description =
      params.notice ??
      (params.transferPicker && others.length === 0
        ? 'No other server is attached to your subscription. Attach this one first, then you can move a seat here.'
        : summary.active
          ? `Manage your **${summary.label}** membership and its Discord-server seats. Run \`/plan\` in each server you own.`
          : 'Pro and Max memberships carry Discord-server seats. Attach a server here, or move an existing seat with **Move a seat here**.');

    const fields = [
      { name: 'Your membership', value: membershipLine, inline: false },
      { name: 'Server seats', value: seatLine, inline: true },
      { name: 'This server', value: currentLine, inline: true },
      { name: 'Attached servers', value: attachedLine, inline: false },
      {
        name: 'Extra game servers',
        value: `**${EXTRA_SERVER_PRICING.label}** per extra game server on Pro or Max. Buy it on koba.games and it is added to this plan within a few minutes.`,
        inline: false,
      },
      {
        name: 'How seats work',
        value:
          'The server owner runs `/plan` to attach a server to their own subscription. **Move a seat here** moves the subscription from one of your servers to this one without changing the plan or expiry.',
        inline: false,
      },
    ];

    if (!isOwner) {
      fields.push({
        name: 'Owner only',
        value: 'Only the server owner can attach or move a subscription to this server. The billing owner can still release a seat.',
        inline: false,
      });
    }

    const embed = buildEmbed({
      title: 'Your KOBA subscription',
      color: summary.active ? COLORS.success : COLORS.gold,
      description,
      fields,
      footer: summary.active
        ? `KOBAbot · ${summary.label} · ${summary.used}/${summary.seatLimit} server seats`
        : 'KOBAbot · no active membership',
    });

    const rows = [];
    if (params.transferPicker && others.length > 0) {
      rows.push(
        row(
          stringSelect({
            id: customId('plan', 'transfer-select'),
            placeholder: 'Choose the server to move the subscription from',
            options: others.map((seat) => ({
              label: seat.name || `Server ${seat.id}`,
              value: String(seat.id),
              description: `Move ${PLAN_CATALOG[normalizePlanId(seat.plan)]?.label ?? seat.plan} here`,
            })),
          }),
        ),
      );
    } else {
      const actions = [];
      if (canManage && summary.active) {
        if (attachedToYou) {
          actions.push(
            button({
              id: customId('plan', 'detach'),
              label: 'Release this server',
              style: ButtonStyle.Danger,
            }),
          );
        } else if (summary.used < summary.seatLimit) {
          actions.push(
            button({
              id: customId('plan', 'attach'),
              label: 'Use a seat here',
              style: ButtonStyle.Success,
            }),
          );
        } else {
          actions.push(button({ id: customId('plan', 'full'), label: 'All seats used', disabled: true }));
        }

        const movable = attachedToYou ? others.length : summary.used;
        if (movable > 0) {
          actions.push(button({ id: customId('plan', 'transfer'), label: 'Move a seat here' }));
        }
      }
      if (actions.length > 0) rows.push(row(...actions));
    }

    const addOns = [];
    const siteUrl = String(env.site?.url ?? '').replace(/\/+$/, '');
    if (siteUrl) {
      // Same page as the add-on button: seats, billing and the extra-server card
      // all live in one dashboard card, so Discord lands people where the
      // controls actually are.
      addOns.push(linkButton({ label: 'Manage seats & billing', url: `${siteUrl}/business/app/#/owner` }));
    }
    if (siteUrl && summary.active) {
      // The site sells the add-on on the same subscription, so the seat and the
      // extra game server arrive together.
      addOns.push(linkButton({ label: `Add a game server · ${EXTRA_SERVER_PRICING.monthlyLabel}`, url: `${siteUrl}/business/app/#/owner` }));
    } else {
      if (config.seatMonthlyUrl) {
        addOns.push(linkButton({ label: `Extra server · ${EXTRA_SERVER_PRICING.monthlyLabel}`, url: config.seatMonthlyUrl }));
      }
      if (config.seatYearlyUrl) {
        addOns.push(linkButton({ label: `Extra server · ${EXTRA_SERVER_PRICING.yearlyLabel}`, url: config.seatYearlyUrl }));
      }
    }
    if (addOns.length > 0) rows.push(row(...addOns));

    rows.push(navRow({ backPanel: 'hub', refreshArgs: ['plan'] }));

    return { embeds: [embed], components: rows };
  },
};
