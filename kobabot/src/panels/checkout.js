import { env } from '../config/env.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { getMembership, isActive } from '../db/repositories/memberships.js';
import { guildPlan, trialForGuild } from '../services/plan-service.js';
import { EXTRA_SERVER_PRICING, PLAN_CATALOG, TRIAL_DAYS } from '../config/plans.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, linkButton, navRow, row } from '../ui/components.js';
import { ButtonStyle } from 'discord.js';
import { relativeTimestamp } from '../utils/format.js';

/** Plan checkout: Basic is free, Pro and Max are monthly or yearly. */
export default {
  id: 'checkout',
  async render({ ctx, params = {} }) {
    const settings = getGuildSettings(ctx.guildId);
    const config = settings.checkout ?? {};
    const membership = getMembership(ctx.userId);
    const memberActive = isActive(ctx.userId);
    const plan = guildPlan(ctx.guildId);
    const trial = trialForGuild(ctx.guildId);

    const open = config.enabled !== false;
    // Plans are bought on koba.games (Stripe) and applied to the Discord server automatically.
    const site = env.site.url;
    const purchaseButtons = [];
    if (open) {
      purchaseButtons.push(linkButton({ label: 'See plans & buy', url: `${site}/#plans` }));
      purchaseButtons.push(linkButton({ label: 'Manage your plan', url: `${site}/business/app/#/owner` }));
      if (config.portalUrl) purchaseButtons.push(linkButton({ label: 'Giveaway portal', url: config.portalUrl }));
      if (config.supportUrl) purchaseButtons.push(linkButton({ label: 'Support', url: config.supportUrl }));
    }

    const planStatus = plan.trial && plan.expiresAt
      ? `**${plan.label} trial** active · ends ${relativeTimestamp(plan.expiresAt, 'R')}`
      : plan.id === 'basic'
        ? '**Basic** · free forever'
        : `**${plan.label}** active${plan.expiresAt ? ` · renews ${relativeTimestamp(plan.expiresAt, 'R')}` : ' · no expiry'}`;

    const fields = [
      { name: 'This server', value: planStatus, inline: false },
      { name: 'Your membership', value: memberActive ? `**${String(membership?.tier ?? 'pro').toUpperCase()}**` : 'No personal membership. Server plans do not require one.', inline: true },
      { name: 'Support', value: 'Identical on every plan. Everyone gets the same support.', inline: true },
      {
        name: `Basic · ${PLAN_CATALOG.basic.priceLabels.monthly} · this server`,
        value: '1 Discord + 1 game server · core bot and 6 core games · 1 giveaway · 14-day analytics · 3 tasks · 1 template · manual export',
        inline: false,
      },
      {
        name: `Pro · ${PLAN_CATALOG.pro.priceLabels.monthly} per server or ${PLAN_CATALOG.pro.priceLabels.yearly}`,
        value: '1 Discord + 1 game server · full games + jackpot/raffle · full telemetry · 5 giveaways · 1 branded hosted page (5k entrants) · 90-day analytics + CSV · 25 tasks · all templates · 1-click backup and restore',
        inline: false,
      },
      {
        name: `Max · ${PLAN_CATALOG.max.priceLabels.monthly} for 2 servers or ${PLAN_CATALOG.max.priceLabels.yearly}`,
        value: '2 Discord + 3 game servers · everything in Pro · network events · 15 giveaways · 5 hosted pages (25k entrants) · 365-day analytics · one dashboard for every server · 100 tasks · custom templates · automatic backups',
        inline: false,
      },
      {
        name: 'Extra servers',
        value: `**${EXTRA_SERVER_PRICING.label}** per additional Discord or game server on Pro or Max.`,
        inline: false,
      },
      {
        name: 'Free trial',
        value: `Pro and Max start with a ${TRIAL_DAYS}-day free trial for 1 Discord server and 1 game server. No card needed, once per server owner. Yearly plans include two months free.`,
        inline: false,
      },
      {
        name: 'Delivery',
        value: 'Buy on koba.games with the same Discord account. The plan is applied to your server automatically.',
        inline: false,
      },
    ];

    const embed = buildEmbed({
      title: 'Plans & checkout',
      color: plan.id === 'basic' ? COLORS.gold : COLORS.success,
      description:
        params.notice ??
        (open
          ? config.note ||
            `Basic is free forever. Pro is ${PLAN_CATALOG.pro.priceLabels.monthly} and Max is ${PLAN_CATALOG.max.priceLabels.monthly}, each with a ${TRIAL_DAYS}-day free trial. Extra Discord or game servers are ${EXTRA_SERVER_PRICING.label} each. Support is the same on every plan.`
          : 'Checkout is closed right now. Ask a server administrator for access.'),
      fields,
      footer: plan.expiresAt
        ? `KOBAbot · ${plan.label} · ${plan.trial ? 'trial' : 'plan'} ends ${new Date(plan.expiresAt).toUTCString()}`
        : `KOBAbot · ${plan.label} plan`,
    });

    const rows = [];
    if (purchaseButtons.length > 0) rows.push(row(...purchaseButtons.slice(0, 5)));
    if (purchaseButtons.length > 5) rows.push(row(...purchaseButtons.slice(5)));

    const trialAvailable = !trial && plan.id === 'basic' && open;
    if (trialAvailable) {
      rows.push(
        row(
          button({ id: customId('checkout', 'trial', 'pro'), label: `Start ${TRIAL_DAYS}-day Pro trial`, style: ButtonStyle.Success }),
          button({ id: customId('checkout', 'trial', 'max'), label: `Start ${TRIAL_DAYS}-day Max trial`, style: ButtonStyle.Success }),
        ),
      );
    }

    rows.push(navRow({ backPanel: 'hub', refreshArgs: ['checkout'] }));

    return { embeds: [embed], components: rows };
  },
};
