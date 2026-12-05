/**
 * Declarative schema for the configuration panels.
 *
 * `path` is a dotted path inside DEFAULT_GUILD_SETTINGS. The generic editor
 * (components/config-editor.js) uses `type` to render the right control, so new
 * settings only need a row here plus a default.
 */

import { CLAN_RANK_MODE_OPTIONS, CLAN_TEMPLATE_OPTIONS, CLAN_RANK_TIERS, RANK_PERMISSIONS } from './clan-ranks.js';

export const FIELD_TYPES = Object.freeze({
  BOOLEAN: 'boolean',
  NUMBER: 'number',
  CHANNEL: 'channel',
  ROLE: 'role',
  TEXT: 'text',
  COLOR: 'color',
  JSON: 'json',
  SELECT: 'select',
});

const boolean = (path, label, help = null) => ({ path, label, type: 'boolean', help });
const select = (path, label, options, help = null) => ({ path, label, type: 'select', options, help });
const number = (path, label, { min, max, help = null } = {}) => ({ path, label, type: 'number', min, max, help });
const channel = (path, label, help = null) => ({ path, label, type: 'channel', help });
const roleList = (path, label, help = null) => ({ path, label, type: 'role', multiple: true, help });
const role = (path, label, help = null) => ({ path, label, type: 'role', multiple: false, help });
const text = (path, label, help = null) => ({ path, label, type: 'text', help });
const color = (path, label) => ({ path, label, type: 'color' });

export const CONFIG_SECTIONS = Object.freeze({
  'battle-pass': {
    label: 'Battle Pass',
    description: 'Rank ladder, XP, VIP access and the real-money premium purchase. Edit ranks in /battle-pass → Rank studio.',
    command: 'battle-pass',
    fields: [
      boolean('battlePass.enabled', 'Enabled'),
      number('battlePass.xpPerTier', 'XP per rank', { min: 10, max: 100_000 }),
      role(
        'battlePass.vipRoleId',
        'VIP track role',
        'Optional role that unlocks the VIP reward track. Premium buyers always unlock it too.',
      ),
      text(
        'battlePass.premium.priceLabel',
        'Premium price label',
        'Shown on the premium card, e.g. $4.99. The actual charge happens on your store page.',
      ),
      text(
        'battlePass.premium.checkoutUrl',
        'Premium checkout URL',
        'Your store page for the premium pass. Buyers enter their Discord ID so the pass reaches this account.',
      ),
      boolean(
        'battlePass.premium.enableCoinPurchase',
        'Allow coin purchase (legacy)',
        'Off by default. Premium is a real-money product; enable only if you also want an in-game coin option.',
      ),
      number('battlePass.premium.coinPrice', 'Coin price (legacy)', { min: 0, max: 10_000_000 }),
    ],
  },
  shop: {
    label: 'Shop',
    description: 'Storefront availability, currencies, products and sales.',
    command: 'shop',
    fields: [
      boolean('shop.enabled', 'Shop enabled'),
      text(
        'shop.itemCommand',
        'Item delivery command',
        'Placeholders: {user} gamertag, {shortname}, {quantity}, {name}. Default: inventory.giveto "{user}" "{shortname}" {quantity}',
      ),
      text('shop.currencies', 'Extra currencies (JSON list)', 'Offered by the quick setup currency dropdown, e.g. ["scrap","metal"].'),
      text('shop.priceTiers', 'Price tier multipliers (JSON)', 'Applied to catalog-derived prices, e.g. {"cheap":0.6,"mid":1,"expensive":2}.'),
      channel('shop.stockAlertChannelId', 'Low stock alert channel', 'Where sold-out and low-stock alerts are posted. Leave unset to disable alerts.'),
      number('shop.lowStockThreshold', 'Low stock threshold', { min: 0, max: 100, help: 'Alert when a limited product has this many or fewer units left.' }),
      text('shop.defaultStock', 'Default stock for new products', 'Blank = unlimited. A number (e.g. 10) makes quick setup and new products start with that stock.'),
      number('shop.stockHistoryDays', 'Stock history retention (days)', { min: 0, max: 3650, help: '0 keeps stock history forever. Older entries are pruned by the maintenance sweep.' }),
      number('shop.stallAlertHours', 'Stalled restock window (hours)', { min: 1, max: 8760, help: 'Warn when a timer-bound product has not moved stock in this many hours.' }),
      select('economy.scope', 'Currency scope', [
        { label: 'Local — this server only', value: 'local' },
        { label: 'Global — every KOBAbot server', value: 'global' },
        { label: 'Partner — linked servers only', value: 'partner' },
      ], 'Partner scope is activated automatically when a partnership request is accepted.'),
      boolean('economy.minted', 'Minted currency', 'When enabled, coins can only be created by the configured sources below. Manual /give and /shop-mint minting are blocked.'),
      boolean('economy.mintSources.games', 'Mint from games'),
      boolean('economy.mintSources.events', 'Mint from events'),
      boolean('economy.mintSources.daily', 'Mint from daily rewards'),
      boolean('economy.mintSources.kills', 'Mint from kill rewards'),
      boolean('economy.mintSources.playtime', 'Mint from playtime'),
      boolean('economy.mintSources.shop', 'Mint from shop coin packs'),
      number('economy.walletCap', 'Wallet cap', { min: 0, max: 100_000_000 }),
      number('economy.bankCap', 'Bank cap', { min: 0, max: 100_000_000 }),
      number('economy.circulationAlert', 'Circulation alert threshold', {
        min: 0,
        max: 1_000_000_000,
        help: 'Wallet + bank volume that turns the circulation readout crimson. 0 disables the alert.',
      }),
      channel(
        'economy.circulationAlertChannelId',
        'Circulation alert channel',
        'Staff channel that gets one alert when circulation crosses the threshold. It re-arms after circulation drops 5% below the threshold.',
      ),
      text('economy.currency', 'Currency name'),
    ],
  },
  marketplace: {
    label: 'Player Marketplace',
    description: 'Player listings, currencies, fees, delivery locks, VIP access and treasury analytics.',
    command: 'market-panel',
    fields: [
      boolean('marketplace.enabled', 'Marketplace open'),
      text('marketplace.currency', 'Marketplace currency', 'Blank uses the economy currency name. Balances still use the server wallet.'),
      number('marketplace.feePercent', 'Transaction fee %', { min: 0, max: 50, help: 'Fees are paid into the server treasury account.' }),
      number('marketplace.lockMinutes', 'Kit/role delivery lock (minutes)', { min: 0, max: 10_080, help: 'Purchased kits and roles cannot be relisted until this lock expires. 0 disables the lock.' }),
      number('marketplace.listingHours', 'Auction length (hours)', { min: 1, max: 720 }),
      number('marketplace.minBidIncrement', 'Minimum bid increment', { min: 1, max: 1_000_000 }),
      boolean('marketplace.modes.buyNow', 'Buy now listings'),
      boolean('marketplace.modes.bid', 'Auction / bid listings'),
      boolean('marketplace.modes.sale', 'On-sale listings'),
      boolean('marketplace.allowItems', 'Allow item listings'),
      boolean('marketplace.allowKits', 'Allow kit listings'),
      boolean('marketplace.allowRoles', 'Allow role listings'),
      boolean('marketplace.vip.enabled', 'VIP marketplace'),
      role('marketplace.vip.roleId', 'VIP role', 'Members with this role can see VIP prices.'),
      text('marketplace.vip.currency', 'VIP currency label', 'Blank uses the marketplace currency. Use the name of your minted VIP currency.'),
      number('marketplace.vip.feePercent', 'VIP transaction fee %', { min: 0, max: 50 }),
      number('marketplace.vip.discountPercent', 'VIP automatic discount %', { min: 0, max: 90, help: 'Applied when a seller does not set an explicit VIP price.' }),
      channel('marketplace.announcementChannelId', 'Marketplace announcements'),
    ],
  },
  onboarding: {
    label: 'Onboarding & Welcome',
    description: 'Welcomer, auto roles, borderwall verification, leaver messages, rules and temp channels.',
    command: 'onboarding',
    fields: [
      boolean('onboarding.enabled', 'Onboarding enabled'),
      boolean('onboarding.welcome.enabled', 'Welcome messages'),
      channel('onboarding.welcome.channelId', 'Welcome channel'),
      text('onboarding.welcome.title', 'Welcome title'),
      text('onboarding.welcome.message', 'Welcome message', 'Tokens: {user}, {server}, {memberCount}, {username}.'),
      boolean('onboarding.welcome.dm', 'Send welcome DM'),
      text('onboarding.welcome.dmMessage', 'Welcome DM message'),
      text('onboarding.welcome.imageUrl', 'Welcome image URL', 'Optional banner image shown in the welcome embed.'),
      color('onboarding.welcome.color', 'Welcome color'),
      boolean('onboarding.autoroles.enabled', 'Auto roles'),
      roleList('onboarding.autoroles.roleIds', 'Auto roles'),
      number('onboarding.autoroles.delaySeconds', 'Auto-role delay (seconds)', { min: 0, max: 3600 }),
      boolean('onboarding.borderwall.enabled', 'Borderwall verification'),
      channel('onboarding.borderwall.channelId', 'Borderwall challenge channel'),
      role('onboarding.borderwall.verifiedRoleId', 'Verified role'),
      number('onboarding.borderwall.timeoutMinutes', 'Verification timeout (minutes)', { min: 1, max: 1440 }),
      boolean('onboarding.borderwall.kick', 'Kick unverified members'),
      text('onboarding.borderwall.message', 'Verification message'),
    ],
  },
  'onboarding-security': {
    label: 'Onboarding Leaver & Channels',
    description: 'Leaver messages, rules delivery, join analytics and temporary voice channels.',
    command: 'onboarding',
    fields: [
      boolean('onboarding.leaver.enabled', 'Leaver messages'),
      channel('onboarding.leaver.channelId', 'Leaver channel'),
      text('onboarding.leaver.message', 'Leaver message', 'Tokens: {user}, {server}, {username}.'),
      boolean('onboarding.rulesOnJoin.enabled', 'Send rules on join'),
      boolean('onboarding.rulesOnJoin.dm', 'Send rules by DM'),
      boolean('onboarding.analytics.enabled', 'Join/leave analytics'),
      boolean('onboarding.tempChannels.enabled', 'Temporary voice channels'),
      channel('onboarding.tempChannels.hubChannelId', 'Join-to-create voice channel'),
      channel('onboarding.tempChannels.categoryId', 'Temp channel category'),
      text('onboarding.tempChannels.name', 'Temp channel name', 'Tokens: {username}, {user}.'),
      number('onboarding.tempChannels.userLimit', 'Temp channel user limit', { min: 0, max: 99, help: '0 leaves the channel unlimited.' }),
    ],
  },
  'onboarding-roles': {
    label: 'Onboarding Roles & Events',
    description: 'Free roles, reaction roles, giveaways, polls and time-based role rewards.',
    command: 'onboarding',
    fields: [
      boolean('onboarding.freeroles.enabled', 'Free roles enabled'),
      channel('onboarding.freeroles.channelId', 'Free roles panel channel'),
      roleList('onboarding.freeroles.roleIds', 'Free role choices'),
      number('onboarding.freeroles.maxRoles', 'Max free roles per member', { min: 1, max: 25 }),
      boolean('onboarding.giveaways.enabled', 'Giveaways enabled'),
      channel('onboarding.giveaways.channelId', 'Giveaway channel'),
      number('onboarding.giveaways.defaultHours', 'Default giveaway hours', { min: 1, max: 720 }),
      number('onboarding.giveaways.defaultWinners', 'Default winner count', { min: 1, max: 25 }),
      boolean('onboarding.giveaways.portalEntries', 'Portal entry links', 'Members run /giveaway-entry to get a personal portal link.'),
      channel('onboarding.giveaways.winnerChannelId', 'Winner announcement channel', 'Where giveaway results are posted. Blank reuses the giveaway channel.'),
      text('onboarding.giveaways.winnerMessage', 'Winner message', 'Tokens: {prize}, {winners}, {count}, {server}.'),
      boolean('onboarding.giveaways.announceInGame', 'Announce winners in game'),
      text('onboarding.giveaways.gameWinnerMessage', 'In-game winner message', 'Tokens: {prize}, {winners} (display names), {ids}, {count}.'),
      boolean('onboarding.polls.enabled', 'Polls enabled'),
      channel('onboarding.polls.channelId', 'Default poll channel'),
      number('onboarding.polls.defaultHours', 'Default poll hours', { min: 1, max: 768 }),
      boolean('onboarding.reactionRoles.enabled', 'Reaction/button roles enabled'),
      channel('onboarding.reactionRoles.channelId', 'Reaction role panel channel'),
      text('onboarding.reactionRoles.entries', 'Reaction role entries (JSON)', 'Array: [{"roleId":"123","label":"Rust"}].'),
      boolean('onboarding.timeRoles.enabled', 'Time roles enabled'),
      text('onboarding.timeRoles.entries', 'Time roles (JSON)', 'Array: [{"roleId":"123","minutes":60}].'),
    ],
  },
  streak: {
    label: 'Daily rewards',
    description: 'Daily login streak: rewards, requirements and the streak badge.',
    command: 'claim',
    fields: [
      boolean('streak.enabled', 'Daily rewards enabled'),
      text('streak.requiredRoleId', 'Required role ID', 'Leave blank so everyone can claim.'),
      number('streak.minLevel', 'Minimum player level', { min: 0, max: 1000 }),
      number('streak.graceHours', 'Streak grace window (hours)', { min: 24, max: 168 }),
      text('streak.badgeId', 'Badge awarded at day 7', 'Badge id from the badge list; blank disables it.'),
      text('streak.rewards', 'Rewards per day (JSON)', 'Array of seven objects: { "day": 1, "coins": 100, "kit": null, "roleId": null, "label": "Coins drop" }.'),
    ],
  },
  announcements: {
    label: 'Announcements',
    description: 'Scheduled Discord and in-game messages with calendar and clock timing.',
    command: 'announcements',
    fields: [
      channel('announcements.channelId', 'Default announcement channel', 'Used when an announcement has no channel of its own.'),
      text('announcements.timezone', 'Schedule time zone', 'IANA zone such as Europe/London or America/New_York. Announcement times use this clock.'),
    ],
  },
  checkout: {
    label: 'Checkout',
    description: 'Plans are bought on koba.games. Optional links shown on /checkout.',
    command: 'checkout',
    fields: [
      boolean('checkout.enabled', 'Checkout open'),
      text('checkout.portalUrl', 'Portal URL', 'Public giveaway portal linked from /checkout.'),
      text('checkout.supportUrl', 'Support URL', 'Where everyone asks for help. Support is the same on every plan.'),
      text('checkout.note', 'Plan description'),
    ],
  },
  'giveaway-portal': {
    label: 'KOBA Pro Giveaway Portal',
    description: 'Subscriber-only branded giveaway page, builder access and public URL.',
    command: 'giveaway-portal',
    fields: [
      boolean('giveawayPortal.enabled', 'Portal enabled'),
      role('giveawayPortal.proRoleId', 'Additional Pro role', 'Members with this role can open the portal builder even without a membership row.'),
      text('giveawayPortal.publicUrl', 'Public dashboard URL', 'Used in the Discord builder link. Leave blank to use DASHBOARD_PUBLIC_URL.'),
    ],
  },
  games: {
    label: 'Games',
    description: 'Casino availability, wager limits and solo/1v1 modes.',
    command: 'play',
    fields: [
      boolean('games.enabled', 'Casino open'),
      boolean('games.soloEnabled', 'Solo enabled'),
      boolean('games.multiplayerEnabled', '1v1 enabled'),
      number('games.minWager', 'Minimum wager', { min: 1, max: 100_000_000 }),
      number('games.maxWager', 'Maximum wager', { min: 1, max: 100_000_000 }),
      number('games.jackpot.milestoneThreshold', 'Jackpot milestone threshold', {
        min: 0,
        max: 100_000_000,
        help: 'Announce once whenever the progressive pool crosses this balance. 0 disables milestone alerts.',
      }),
      channel('games.jackpot.milestoneChannelId', 'Jackpot milestone channel', 'Where jackpot milestone announcements are posted. Leave unset to disable alerts.'),
      text('games.solo', 'Solo games (JSON)'),
      text('games.multiplayer', '1v1 games (JSON)'),
    ],
  },
  lfg: {
    label: 'Looking for Group',
    description: 'LFG availability, local/global scope and party limits.',
    command: 'lfg',
    fields: [
      boolean('lfg.enabled', 'LFG enabled'),
      select('lfg.scope', 'LFG scope', [
        { label: 'Local — this server only', value: 'local' },
        { label: 'Global — all LFG-enabled servers', value: 'global' },
      ]),
      channel('lfg.channelId', 'LFG channel'),
      number('lfg.maxActivePerUser', 'Max active listings per user', { min: 1, max: 25 }),
      number('lfg.defaultPlayers', 'Default party size', { min: 2, max: 20 }),
    ],
  },
  economy: {
    label: 'Economy',
    description: 'Auctions, marketplace, referrals and tradeable roles.',
    command: 'economy',
    fields: [
      number('economy.transferFeePercent', 'Transfer fee %', { min: 0, max: 50 }),
      number('economy.deathPenaltyPercent', 'Death penalty %', { min: 0, max: 100 }),
      number('economy.referralBonus', 'Referral bonus', { min: 0, max: 1_000_000 }),
      number('economy.bountyMinimum', 'Minimum bounty', { min: 1, max: 1_000_000 }),
      roleList('access.teamRoleIds', 'Tradeable team roles'),
    ],
  },
  events: {
    label: 'Events',
    description: 'Recurring gifts and event prize drops.',
    command: 'events',
    fields: [
      number('events.giftIntervalMinutes', 'Gift interval (minutes)', { min: 5, max: 10_080 }),
      number('events.giftAmount', 'Gift amount', { min: 0, max: 1_000_000 }),
      channel('events.giftChannelId', 'Gift channel'),
    ],
  },
  misc: {
    label: 'Miscellaneous',
    description: 'Auto-kits, leaderboards, ORP appearance and playtime coins.',
    command: 'misc',
    fields: [
      boolean('misc.autoKitsEnabled', 'Auto-kits enabled'),
      boolean('misc.playtimeCoinsEnabled', 'Playtime coins enabled'),
      number('economy.playtimeReward', 'Playtime reward', { min: 0, max: 100_000 }),
      number('economy.playtimeIntervalMinutes', 'Playtime payout every (minutes)', { min: 1, max: 1440 }),
      number('economy.boosterMultiplier', 'Nitro booster multiplier', { min: 1, max: 10 }),
      color('misc.orpAppearance.shieldColor', 'ORP shield color'),
      boolean('misc.orpAppearance.showOnMap', 'Show ORP on map'),
    ],
  },
  'leaderboard-prizes': {
    label: 'Leaderboard prizes',
    description: 'Daily, weekly, monthly and yearly 1st/2nd/3rd prizes for every board.',
    command: 'leaderboards',
    fields: [
      boolean('leaderboardPrizes.enabled', 'Show prize chests on boards'),
      text('leaderboardPrizes.displayPeriod', 'Period shown on boards', 'daily, weekly, monthly or yearly.'),
    ],
  },
  staff: {
    label: 'Staff',
    description: 'Staff applications, recurring broadcasts and sessions.',
    command: 'staff',
    fields: [
      boolean('staff.applicationsOpen', 'Applications open'),
      channel('staff.panelChannelId', 'Application panel channel'),
      channel('staff.reviewChannelId', 'Review channel'),
      channel('channels.broadcasts', 'Broadcast channel'),
      roleList('staff.recruiterRoleIds', 'Recruiter roles'),
    ],
  },
  killfeed: {
    label: 'Killfeed',
    description: 'Regional (player region), guild (current Rust server) and global (all KOBAbot servers) feeds.',
    command: 'killfeed',
    fields: [
      boolean('killfeed.enabled', 'Guild killfeed enabled'),
      channel('channels.killfeed', 'Guild killfeed channel', 'The Rust server in this Discord the player is actually playing on.'),
      boolean('killfeed.regionalEnabled', 'Regional killfeed enabled'),
      channel('channels.regionalKillfeed', 'Regional killfeed channel', 'One thread per player region; the player’s current region picks the thread.'),
      boolean('killfeed.globalEnabled', 'Global killfeed enabled'),
      channel('channels.globalKillfeed', 'Global killfeed channel'),
      boolean('killfeed.showNpc', 'Show NPC kills'),
      boolean('killfeed.embed', 'Post killfeed as embeds', 'Embeds attach the killer’s real rank badge icon; plain messages show the rank name only.'),
      number('killfeed.rewardCoins', 'Kill reward'),
      number('economy.killRewardPlayer', 'Player kill reward'),
      number('economy.killRewardScientist', 'Scientist kill reward'),
      text(
        'killfeed.layout',
        'Guild layout template',
        'Helios + KOBA tokens. Try {KillerClanTag} {KillerPlayerName} · {KillerKobaScore} KOBA · BP {KillerBattlePassTier}.',
      ),
      text('killfeed.regionalLayout', 'Regional layout template', 'Rendered inside each player-region thread with the same Helios + KOBA token set.'),
      text('killfeed.globalLayout', 'Global layout template', 'Global kills use {server} plus the standard kill tokens; KOBA progression tokens also work here.'),
    ],
  },
  telemetry: {
    label: 'Server activity',
    description: 'Join/leave, death, PvE event and admin messages in the analytics channel.',
    command: 'config',
    fields: [
      boolean('telemetry.joins', 'Join messages'),
      boolean('telemetry.leaves', 'Leave messages'),
      boolean('telemetry.deaths', 'Player death messages'),
      boolean('telemetry.pveEvents', 'PvE event messages'),
      boolean('telemetry.adminOverrides', 'Admin action messages'),
      boolean('telemetry.browserStatus', 'Browser status messages'),
      number(
        'telemetry.eventCooldownMinutes',
        'Event cooldown (minutes)',
        { min: 0, max: 1440, help: 'Discord posts for a repeated event on one server within this window. 0 posts every one. The in-game announcement still fires every time.' },
      ),
    ],
  },
  rules: {
    label: 'Server Rules',
    description: 'Your server rules: title, text, support channel and footer.',
    command: 'config rules',
    fields: [
      text('messages.rules.title', 'Rules embed title'),
      text('messages.rules.text', 'Rules text', 'Markdown works. {support} becomes the ticket/support channel mention.'),
      channel('messages.rules.channelId', 'Default rules channel'),
      channel('messages.rules.supportChannelId', 'Rules support channel', 'Mentioned by {support}. Leave unset to fall back to the ticket channel.'),
      text('messages.rules.footer', 'Rules footer', 'Leave blank to use the brand copyright.'),
    ],
  },
  features: {
    label: 'Feature switches',
    description: 'Turn each major system on or off with a dropdown. Changes save immediately.',
    command: 'config',
    fields: [
      boolean('games.enabled', 'Casino'),
      boolean('games.soloEnabled', 'Solo casino games'),
      boolean('games.multiplayerEnabled', '1v1 challenges'),
      boolean('shop.enabled', 'Shop'),
      boolean('lfg.enabled', 'Looking for Group'),
      boolean('partnerships.enabled', 'Partnership requests'),
      boolean('streak.enabled', 'Daily rewards'),
      boolean('battlePass.enabled', 'Battle pass'),
      boolean('killfeed.enabled', 'Killfeed'),
      boolean('killfeed.regionalEnabled', 'Regional killfeed'),
      boolean('killfeed.globalEnabled', 'Global killfeed'),
      boolean('clan.enabled', 'Clans'),
      boolean('frank.enabled', 'Frank FAQ'),
      boolean('staff.applicationsOpen', 'Staff applications'),
      boolean('leaderboardPrizes.enabled', 'Leaderboard prizes'),
      boolean('misc.autoKitsEnabled', 'Auto-kits'),
      boolean('misc.playtimeCoinsEnabled', 'Playtime coins'),
      boolean('economy.minted', 'Minted currency'),
      boolean('tickets.enabled', 'Support tickets'),
      boolean('moderation.enabled', 'Moderation commands'),
      boolean('bounties.enabled', 'Bounties'),
      boolean('leaderboards.enabled', 'Leaderboards'),
      boolean('challenges.enabled', 'Challenges & progression'),
      boolean('referrals.enabled', 'Referrals'),
      boolean('events.enabled', 'Server events'),
      boolean('marketplace.enabled', 'Player marketplace'),
    ],
  },
  partnerships: {
    label: 'Partnerships',
    description: 'Cross-server partnership requests and the currency handshake.',
    command: 'partner status',
    fields: [
      boolean('partnerships.enabled', 'Partnership requests enabled'),
      channel('partnerships.requestChannelId', 'Request inbox channel', 'Incoming requests are posted here. Leave unset to DM the server owner.'),
      number('partnerships.minMembers', 'Minimum member count', {
        min: 0,
        max: 1_000_000,
        help: 'Requests from servers below this member count are rejected. 0 disables the gate.',
      }),
      channel('partnerships.announcementChannelId', 'Public announcement channel', 'Accepted partnerships are posted here in both servers. Falls back to the broadcast channel.'),
    ],
  },
  messages: {
    label: 'Rotating Messages',
    description: 'Rotating message categories and intervals.',
    command: 'messages',
    fields: [
      number('messages.intervalSeconds', 'Interval (seconds)', { min: 60, max: 86_400 }),
      channel('channels.broadcasts', 'Broadcast channel'),
      channel('channels.welcome', 'Welcome channel'),
      text('messages.rotating', 'Message categories (JSON)'),
      channel('messages.rules.channelId', 'Default rules channel'),
      channel('messages.rules.supportChannelId', 'Rules support channel', 'Mentioned by {support} in the rules text. Leave unset to fall back to the ticket channel.'),
      text('messages.rules.title', 'Rules embed title'),
      text('messages.rules.text', 'Rules text', 'Markdown works. {support} becomes the ticket channel mention.'),
      text('messages.rules.footer', 'Rules footer', 'Leave blank to use the brand copyright.'),
    ],
  },
  frank: {
    label: 'Frank FAQ',
    description: "Frank's keyword-triggered FAQ answers.",
    command: 'frank',
    fields: [
      boolean('frank.enabled', 'Frank enabled'),
      channel('frank.channelIds', 'Answer channels'),
      text('frank.answers', 'Keyword answers (JSON)'),
    ],
  },
  clan: {
    label: 'Clans',
    description: 'Clan tags, rules, ranks, badges and war settings.',
    command: 'clan',
    fields: [
      boolean('clan.enabled', 'Clans enabled'),
      number('clan.maxMembers', 'Max members', { min: 2, max: 100 }),
      number('clan.tagMaxLength', 'Max tag length', { min: 2, max: 8 }),
      number('clan.createCost', 'Creation cost', { min: 0, max: 1_000_000 }),
      boolean('clan.warsEnabled', 'Wars enabled'),
      boolean('clan.friendlyFireProtection', 'Friendly fire protection'),
      select(
        'clan.rankMode',
        'Clan rank mode',
        CLAN_RANK_MODE_OPTIONS.map((option) => ({ label: option.label, value: option.value, description: option.description })),
        'Locked gives every clan the server ladder. Clan Custom allows names and built-in icons. Full Freedom also allows uploads.',
      ),
      select(
        'clan.rankTemplate',
        'Server rank template',
        CLAN_TEMPLATE_OPTIONS.map((option) => ({ label: option.label, value: option.value, description: option.description })),
        'Changing this applies the 25-rank ladder to every clan on the server.',
      ),
      boolean(
        'clan.requireBadgeApproval',
        'Require approval for custom clan badges',
        'Uploaded rank badges stay pending until a server owner approves them with /team rank approve.',
      ),
      boolean(
        'clan.syncDiscordRoles',
        'Sync clan ranks to Discord roles',
        'KOBAbot creates one role per rank and moves members when they are promoted or demoted. Needs Manage Roles.',
      ),
    ],
  },
  'clan-ranks': {
    label: 'Clan Rank Tiers',
    description: 'Tier 1 Entry · 2 Core · 3 Trusted · 4 Command · 5 Leader. Each checkbox applies to every rank in that bracket.',
    command: 'clan',
    fields: CLAN_RANK_TIERS.flatMap((tier) =>
      RANK_PERMISSIONS.filter((permission) => permission.tier === tier.tier).map((permission) =>
        boolean(
          `clan.tierPermissions.${tier.tier}.${permission.key}`,
          `Tier ${tier.tier} ${tier.name} · ${permission.label}`,
          permission.description,
        ),
      ),
    ),
  },
  backup: {
    label: 'Backup',
    description: 'Export or restore server settings and Discord structure.',
    command: 'backup',
    fields: [
      number('backup.autoBackupHours', 'Auto backup hours', { min: 0, max: 720 }),
      number('settlement.walletTaxPercent', 'Wallet tax %', { min: 0, max: 50 }),
    ],
  },
});

export function sectionById(id) {
  return CONFIG_SECTIONS[id] ?? null;
}

export function fieldByPath(section, pathToField) {
  return section?.fields?.find((field) => field.path === pathToField) ?? null;
}

export function allSections() {
  return Object.entries(CONFIG_SECTIONS).map(([id, section]) => ({ id, ...section }));
}
