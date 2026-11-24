/**
 * Destinations for every control-panel hub.
 *
 * The hubs exist so players, moderators, admins, server owners, KOBA staff and
 * superadmins never need to remember slash commands: every panel is reachable
 * from a menu, and the hub handler re-checks the tier before opening a panel.
 */

export const HUB_PLAYER_DESTINATIONS = Object.freeze([
  { id: 'shop', label: 'Shop', description: 'Buy kits, items and coin packs.' },
  { id: 'freeroles', label: 'Free roles', description: 'Choose self-assignable roles.' },
  { id: 'player-panel', label: 'Kit claim', description: 'Claim free and purchased kits.' },
  { id: 'play', label: 'Casino', description: 'Solo or 1v1 casino games.' },
  { id: 'claim', label: 'Daily rewards', description: 'Streak, crates and daily coins.' },
  { id: 'coins', label: 'Wallet', description: 'Balance, bank and transfers.' },
  { id: 'leaderboards', label: 'Leaderboards', description: 'Top players by metric.' },
  { id: 'battle-pass', label: 'Battle pass', description: 'Tiers, progress and rewards.' },
  { id: 'progression', label: 'Challenges', description: 'Badges and milestones.' },
  { id: 'bounty', label: 'Bounties', description: 'Place and claim bounties.' },
  { id: 'rivals', label: 'Rivals', description: 'Find a rival and race to 3, 5 or 10 kills.' },
  { id: 'team', label: 'Teams', description: 'Create or join a clan.' },
  { id: 'lfg', label: 'Looking for group', description: 'Find teammates for the next wipe.' },
  { id: 'referral', label: 'Referrals', description: 'Invite codes and rewards.' },
  { id: 'support', label: 'Support', description: 'Open a private ticket.' },
  { id: 'checkout', label: 'KOBA Pro checkout', description: 'Plans, membership status and store links.' },
]);

export const HUB_MOD_DESTINATIONS = Object.freeze([
  { id: 'mod', label: 'Moderation', description: 'Cases, warnings, bans and appeals.' },
  { id: 'staff', label: 'Staff panel', description: 'Applications, reports and staff tools.' },
  { id: 'wipe', label: 'Wipes', description: 'Wipe schedules and countdowns.' },
  { id: 'status', label: 'Server status', description: 'Live WebRCON fleet state and uptime.' },
]);

export const HUB_ADMIN_DESTINATIONS = Object.freeze([
  { id: 'setup', label: 'Guided setup', description: 'Game server, channels, play style and staff.' },
  { id: 'doctor', label: 'Server check', description: 'See what works and fix what does not.' },
  { id: 'server', label: 'Server management', description: 'Rust servers, status and wipes.' },
  { id: 'announcements', label: 'Announcements', description: 'Schedule Discord and in-game messages.' },
  { id: 'staff', label: 'Staff panel', description: 'Applications, reports and staff tools.' },
  { id: 'mod', label: 'Moderation', description: 'Cases, warnings and bans.' },
  { id: 'config', label: 'Configuration', description: 'Every guild setting.' },
  { id: 'shop-admin', label: 'Shop admin', description: 'Currencies, categories and products.' },
  { id: 'shop-manage', label: 'Shop manager', description: 'Stock, pricing and product edits.' },
  { id: 'kit-panel', label: 'Kit management', description: 'Register and remove kits.' },
  { id: 'templates', label: 'Templates', description: 'Apply layouts and repair the server.' },
  { id: 'game-setup', label: 'Game setup', description: 'Casino limits and toggles.' },
  { id: 'streak-admin', label: 'Daily rewards setup', description: 'Build your own login streak, rewards and badge.' },
  { id: 'leaderboard-prizes', label: 'Leaderboard prizes', description: 'Set 1st, 2nd and 3rd prizes for each board.' },
  { id: 'license', label: 'Licenses', description: 'Server licenses and plans.' },
  { id: 'analytics', label: 'Analytics', description: 'Activity and economy metrics.' },
  { id: 'market-admin', label: 'Marketplace admin', description: 'Fees, treasury and seller analytics.' },
  { id: 'onboarding', label: 'Onboarding', description: 'Welcome, verification, roles and giveaways.' },
  { id: 'giveaways', label: 'Giveaways', description: 'Create giveaways and draw winners.' },
  { id: 'polls', label: 'Polls', description: 'Create polls and view voter analytics.' },
  { id: 'giveaway-portal', label: 'Giveaway portal', description: 'Customize the KOBA Pro giveaway page.' },
  { id: 'wipe', label: 'Wipes', description: 'Wipe schedules and countdowns.' },
  { id: 'status', label: 'Server status', description: 'Live WebRCON fleet state and uptime.' },
]);

export const HUB_OWNER_DESTINATIONS = Object.freeze([
  { id: 'setup', label: 'Guided setup', description: 'Game server, channels, play style and staff.' },
  { id: 'doctor', label: 'Server check', description: 'See what works and fix what does not.' },
  { id: 'server', label: 'Server management', description: 'Rust servers, status and wipes.' },
  { id: 'announcements', label: 'Announcements', description: 'Schedule Discord and in-game messages.' },
  { id: 'config', label: 'Configuration', description: 'Every guild setting.' },
  { id: 'onboarding', label: 'Onboarding', description: 'Welcome, verification, roles and giveaways.' },
  { id: 'giveaways', label: 'Giveaways', description: 'Create giveaways and draw winners.' },
  { id: 'giveaway-portal', label: 'Giveaway portal', description: 'Subscriber giveaway page and winner setup.' },
  { id: 'polls', label: 'Polls', description: 'Polls, automation and voter analytics.' },
  { id: 'checkout', label: 'Checkout', description: 'KOBA Pro plans and store links.' },
  { id: 'staff', label: 'Staff panel', description: 'Applications, reports and staff tools.' },
  { id: 'mod', label: 'Moderation', description: 'Cases, warnings and bans.' },
  { id: 'templates', label: 'Templates', description: 'Apply layouts and repair the server.' },
  { id: 'license', label: 'Licenses', description: 'Server licenses and plans.' },
  { id: 'analytics', label: 'Analytics', description: 'Activity and economy metrics.' },
  { id: 'market-admin', label: 'Marketplace admin', description: 'Fees, treasury and seller analytics.' },
  { id: 'shop-admin', label: 'Shop admin', description: 'Currencies, categories and products.' },
  { id: 'kit-panel', label: 'Kit management', description: 'Register and remove kits.' },
  { id: 'wipe', label: 'Wipes', description: 'Wipe schedules and countdowns.' },
  { id: 'status', label: 'Server status', description: 'Live WebRCON fleet state and uptime.' },
  { id: 'leaderboard-prizes', label: 'Leaderboard prizes', description: 'Set the prize table for every board.' },
  { id: 'streak-admin', label: 'Daily rewards setup', description: 'Streak rewards and badges.' },
  { id: 'game-setup', label: 'Game setup', description: 'Casino limits and toggles.' },
]);

export const HUB_KOBA_DESTINATIONS = Object.freeze([
  { id: 'license', label: 'Licenses', description: 'Server licenses, plans and renewals.' },
  { id: 'analytics', label: 'Platform analytics', description: 'Activity and economy metrics.' },
  { id: 'status', label: 'Fleet status', description: 'Every connected WebRCON server.' },
  { id: 'market-admin', label: 'Marketplace admin', description: 'Fees, treasury and seller analytics.' },
  { id: 'giveaways', label: 'Giveaways', description: 'Campaign giveaways and draws.' },
  { id: 'giveaway-portal', label: 'Giveaway portal', description: 'Subscriber portal configuration.' },
  { id: 'polls', label: 'Polls', description: 'Community polls and analytics.' },
  { id: 'announcements', label: 'Announcements', description: 'Platform-wide scheduled messages.' },
  { id: 'templates', label: 'Templates', description: 'Official layout templates.' },
]);

export const HUB_SUPERADMIN_DESTINATIONS = Object.freeze([
  { id: 'dev', label: 'Developer tools', description: 'Guild approval, licenses and memberships.' },
  { id: 'license', label: 'Licenses', description: 'Every server license and plan.' },
  { id: 'server', label: 'Server management', description: 'WebRCON fleet and global servers.' },
  { id: 'config', label: 'Configuration', description: 'Every guild setting.' },
  { id: 'templates', label: 'Templates', description: 'Layouts and repair tools.' },
  { id: 'announcements', label: 'Announcements', description: 'Scheduled Discord and in-game messages.' },
  { id: 'analytics', label: 'Analytics', description: 'Platform activity and economy.' },
  { id: 'market-admin', label: 'Marketplace admin', description: 'Fees, treasury and seller analytics.' },
  { id: 'status', label: 'Fleet status', description: 'Live server state and uptime.' },
  { id: 'wipe', label: 'Wipes', description: 'Wipe schedules and countdowns.' },
  { id: 'polls', label: 'Polls', description: 'Polls and voter analytics.' },
]);

/**
 * Hub id → its destination menu and the tier that may use it. Gating per hub
 * matters because ids such as `polls`, `announcements` and `giveaway-portal`
 * appear in several menus; a single merged map would give them the strictest
 * tier and lock admins out of their own hub.
 */
export const HUB_SETS = Object.freeze({
  hub: { tier: 'player', destinations: HUB_PLAYER_DESTINATIONS },
  'mod-hub': { tier: 'staff', destinations: HUB_MOD_DESTINATIONS },
  'admin-hub': { tier: 'admin', destinations: HUB_ADMIN_DESTINATIONS },
  'owner-hub': { tier: 'admin', destinations: HUB_OWNER_DESTINATIONS },
  'koba-hub': { tier: 'official', destinations: HUB_KOBA_DESTINATIONS },
  'superadmin-hub': { tier: 'developer', destinations: HUB_SUPERADMIN_DESTINATIONS },
});
