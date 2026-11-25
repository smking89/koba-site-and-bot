/**
 * KOBAbot packaging.
 *
 * Plans are attached to a guild. Basic is free forever; Pro and Max are billed
 * monthly or yearly, and annual billing is two months cheaper than twelve
 * monthly payments. Support is identical on every plan.
 */

export const DAY_MS = 86_400_000;
// Pro and Max trials run for two months (60 days), once per Discord owner.
export const TRIAL_DAYS = 60;
/** A trial is one Discord server and one game server, on Pro and on Max alike. */
export const TRIAL_LIMITS = Object.freeze({ discordServers: 1, rconServers: 1 });
export const ANNUAL_FREE_MONTHS = 2;

/**
 * One add-on price works on both Pro and Max: $4.99/month or $49.90/year per extra
 * Discord server or game server (two months free yearly).
 */
export const EXTRA_SERVER_PRICING = Object.freeze({
  monthly: 4.99,
  yearly: 49.9,
  monthlyLabel: '$4.99/mo',
  yearlyLabel: '$49.90/yr',
  label: '$4.99/month or $49.90/year',
});

export const PLAN_IDS = Object.freeze(['basic', 'pro', 'max']);

/** Games every plan can open. Everything else is a Pro/Max entitlement. */
export const CORE_SOLO_GAMES = Object.freeze(['blackjack', 'dice', 'wheel', 'slots', 'crash', 'mines']);
export const CORE_MULTIPLAYER_GAMES = Object.freeze(['dice']);

export const PLAN_CATALOG = Object.freeze({
  basic: Object.freeze({
    id: 'basic',
    label: 'Basic',
    tagline: 'A new server getting started',
    prices: Object.freeze({ monthly: 0, yearly: 0 }),
    priceLabels: Object.freeze({ monthly: '$0', yearly: '$0' }),
    limits: Object.freeze({
      discordServers: 1,
      rconServers: 1,
      activeGiveaways: 1,
      hostedGiveawayPages: 0,
      hostedEntrants: 0,
      analyticsDays: 14,
      scheduledTasks: 3,
      // 1 saved template. null means unlimited.
      savedTemplates: 1,
    }),
    features: Object.freeze({
      coreGames: true,
      fullGames: false,
      jackpot: false,
      raffle: false,
      networkEvents: false,
      advancedTelemetry: false,
      networkTelemetry: false,
      hostedPages: false,
      customSubdomain: false,
      pageStyling: false,
      faqStyling: false,
      csvExports: false,
      networkDashboard: false,
      customTemplates: false,
      whiteLabel: false,
      backupRestore: false,
      autoBackups: false,
    }),
    branding: 'Powered by KOBA badge on hosted pages',
    games: 'Core set: blackjack, dice, wheel, slots, crash, mines',
    rcon: 'Basic live stats and killfeed',
    includes: Object.freeze([
      'Core bot: economy, shop, kits, daily rewards, tickets, moderation, teams, LFG, referrals, polls and onboarding',
      'Core games: blackjack, dice, wheel, slots, crash and mines',
      'Basic live WebRCON stats and killfeed',
      '1 active Discord giveaway',
      '14 days of analytics',
      '3 scheduled tasks',
      '1 saved server template',
      'Manual config export',
      'Powered by KOBA badge on hosted pages',
    ]),
  }),

  pro: Object.freeze({
    id: 'pro',
    label: 'Pro',
    tagline: 'One growing community',
    prices: Object.freeze({ monthly: 9.99, yearly: 99 }),
    priceLabels: Object.freeze({ monthly: '$9.99/mo', yearly: '$99/yr' }),
    limits: Object.freeze({
      discordServers: 1,
      rconServers: 1,
      activeGiveaways: 5,
      hostedGiveawayPages: 1,
      hostedEntrants: 5_000,
      analyticsDays: 90,
      scheduledTasks: 25,
      savedTemplates: null,
    }),
    features: Object.freeze({
      coreGames: true,
      fullGames: true,
      jackpot: true,
      raffle: true,
      networkEvents: false,
      advancedTelemetry: true,
      networkTelemetry: false,
      hostedPages: true,
      customSubdomain: true,
      pageStyling: true,
      faqStyling: true,
      csvExports: true,
      networkDashboard: false,
      customTemplates: false,
      whiteLabel: false,
      backupRestore: true,
      autoBackups: false,
    }),
    branding: 'Custom giveaway page branding: logo, colours, subdomain',
    games: 'Full suite + progressive jackpot and raffle',
    rcon: 'Full analytics, protection and advanced filters',
    includes: Object.freeze([
      'Everything in Basic',
      '1 Discord server + 1 game server (extra servers $4.99/mo each)',
      '1-click backup and restore',
      'Full game suite + progressive jackpot and raffle',
      'Full analytics, protection and advanced filters',
      '5 active Discord giveaways',
      '1 branded hosted giveaway page with custom subdomain, bonus tasks, FAQ and 5,000 entrants',
      'Logo, colours, FAQ and page styling',
      '90 days of analytics + CSV exports',
      '25 scheduled tasks',
      'Every built-in and saved server template',
    ]),
  }),

  max: Object.freeze({
    id: 'max',
    label: 'Max',
    tagline: 'A main server plus a second or test server',
    prices: Object.freeze({ monthly: 17.99, yearly: 179 }),
    priceLabels: Object.freeze({ monthly: '$17.99/mo', yearly: '$179/yr' }),
    limits: Object.freeze({
      discordServers: 2,
      rconServers: 3,
      activeGiveaways: 15,
      hostedGiveawayPages: 5,
      hostedEntrants: 25_000,
      analyticsDays: 365,
      scheduledTasks: 100,
      savedTemplates: null,
    }),
    features: Object.freeze({
      coreGames: true,
      fullGames: true,
      jackpot: true,
      raffle: true,
      networkEvents: true,
      advancedTelemetry: true,
      networkTelemetry: true,
      hostedPages: true,
      customSubdomain: true,
      pageStyling: true,
      faqStyling: true,
      csvExports: true,
      networkDashboard: true,
      customTemplates: true,
      // White-label is an installation-wide superadmin tool (/white-label), never a plan feature.
      whiteLabel: false,
      backupRestore: true,
      autoBackups: true,
    }),
    branding: 'Custom giveaway page branding on every server',
    games: 'Full suite + network events',
    rcon: 'Full analytics across the network',
    includes: Object.freeze([
      'Everything in Pro',
      '2 Discord servers + 3 game servers (extra servers $4.99/mo each)',
      'Full suite + network events',
      'Combined analytics across your servers',
      'Automatic scheduled backups',
      '15 active Discord giveaways',
      'Up to 5 hosted giveaway pages with 25,000 entrants each',
      'One dashboard for every server in your network',
      '365 days of analytics + combined dashboard',
      '100 scheduled tasks',
      'Every template plus the custom template builder',
    ]),
  }),
});

/** Older rows used `free`, and licenses used `enterprise`. Keep them working. */
export function normalizePlanId(value) {
  const id = String(value ?? '').trim().toLowerCase();
  if (id === 'free' || id === 'basic') return 'basic';
  // Legacy lifetime memberships are Pro access with no expiry.
  if (id === 'pro' || id === 'lifetime') return 'pro';
  if (id === 'max' || id === 'enterprise') return 'max';
  return 'basic';
}

export function planDefinition(value) {
  return PLAN_CATALOG[normalizePlanId(value)];
}

export function isPaidPlan(value) {
  return normalizePlanId(value) !== 'basic';
}

/** null = unlimited. */
export function formatPlanLimit(limit) {
  return limit === null || limit === undefined ? 'Unlimited' : String(limit);
}

export function planPriceLine(planId) {
  const plan = planDefinition(planId);
  if (plan.id === 'basic') return '$0 forever';
  return `${plan.priceLabels.monthly} or ${plan.priceLabels.yearly}`;
}

/** Rows for the pricing comparison table and the landing page. */
export const PLAN_COMPARISON = Object.freeze([
  { label: 'Servers included', values: ['1 Discord + 1 game server', '1 Discord + 1 game server', '2 Discord + 3 game servers'] },
  { label: 'Core bot & feed', values: ['Full core bot, live stats & killfeed', 'Everything in Basic', 'Everything in Pro'] },
  { label: 'Mini-games', values: ['6 core games', 'Full game suite + jackpot & raffle', 'Full game suite + jackpot & raffle'] },
  { label: 'Giveaways', values: ['1 active giveaway', '5 active + 1 custom giveaway page (5k entrants)', '15 active + 5 custom giveaway pages (25k entrants each)'] },
  { label: 'Stats & exports', values: ['14-day history', '90-day history + CSV export', '365-day history + cross-server view'] },
  { label: 'Automation & templates', values: ['3 scheduled tasks · 1 saved template', '25 scheduled tasks · all templates + 1-click backup', '100 scheduled tasks · custom template builder + auto-backups'] },
  { label: 'Protection & filters', values: ['Standard', 'Full protection & advanced filters', 'Full protection & network-wide filters'] },
  { label: 'Branding', values: ['Powered by KOBA badge', 'Giveaway page logo, colours & subdomain', 'Same on every server'] },
]);
