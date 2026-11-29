// What each dashboard page does, in plain words. Shown by the ? Help panel and the Get started wizard.
// Each entry: what (one or two sentences), steps (how to use it), tips (good to know).

export const GUIDES = {
  start: {
    what: "A checklist that walks you through setting up KOBA, one step at a time. Each step shows whether it is done and takes you to the right page.",
    steps: ["Work down the list from the top.", "Press the button on a step to open the page that does it.", "Come back here any time: steps tick themselves off as they are done."],
    tips: ["Steps marked optional can wait until you need them."],
  },
  overview: {
    what: "A quick look at your server: players online, the live feed and recent activity.",
    steps: ["Check the numbers at the top for players and wipe time.", "Use the filter buttons on the feed to show only kills, chat or events."],
    tips: ["Press Sync in the top bar to refresh everything now."],
  },
  players: {
    what: "Everyone KOBA knows on your server, with their stats and admin actions.",
    steps: ["Search for a player.", "Open a player to kick, ban, mute, give coins or kits."],
    tips: ["Actions you take here are written to the audit log."],
  },
  live: {
    what: "Every console and chat line from your game servers as it happens, and a box to send console commands.",
    steps: ["Pick one server or all servers at the top.", "Turn line types on or off with the coloured buttons (Chat, Kill, Event…).", "To send a command, pick one server, type it and press Send. The reply shows in the feed."],
    tips: ["IP addresses are hidden.", "Every command you send is written to the audit log.", "Quick-chat phrases show here as codes like d11_quick_chat_…; copy them for Home teleports or Skip night."],
  },
  health: {
    what: "Graphs of players, frame rate, entities and memory for each game server.",
    steps: ["Pick a server.", "Choose 6 hours, 24 hours, 7 days or 30 days."],
    tips: ["KOBAbot takes a sample every 5 minutes while the server is connected and keeps 30 days.", "Some console servers do not report frame rate, entities or memory."],
  },
  servers: {
    what: "Connect your game servers to KOBAbot and turn KOBAbot systems on or off.",
    steps: ["Press Add a game server and enter the IP, RCON port and RCON password. KOBAbot tests the connection before saving.", "Use Map details to save map size and seed.", "Use the System switches to turn features like the shop or minigames on and off."],
    tips: ["Leaving the password blank when editing keeps the saved one, as long as the IP and port stay the same.", "Your plan decides how many game servers you can connect."],
  },
  server: {
    what: "Extra server tools: modifiers, world time, item bans, broadcasts and quick actions.",
    steps: ["Choose a tool and fill in its fields.", "For timed messages and command groups, use Schedules & night instead."],
    tips: [],
  },
  entities: {
    what: "Spawn entities, save locations, schedule respawns and use builders like bridges and houses.",
    steps: ["Pick a player and an entity, then spawn it.", "Save a location to reuse it.", "Use a builder to place a ready-made structure near a player."],
    tips: ["Commands go through KOBAbot when a game server is connected."],
  },
  wipes: {
    what: "Wipe schedules and wipe events for your servers.",
    steps: ["Set when your server wipes.", "Choose what resets on a wipe."],
    tips: [],
  },
  stats: {
    what: "Totals and top players for kills, deaths, currency, XP and playtime, plus posting a leaderboard to Discord.",
    steps: ["Search or sort the player list.", "To post a leaderboard picture, pick a board and a channel, then press Post leaderboard."],
    tips: ["Hide staff from stats keeps the owner, admins and staff roles off the stats and every leaderboard."],
  },
  killfeed: {
    what: "How player kills look in your Discord kill feed.",
    steps: ["Edit the layout with the placeholders shown.", "Send a test kill to see it in Discord."],
    tips: ["Deaths to traps, NPCs and events have their own page: Death & events."],
  },
  "death-messages": {
    what: "A message for every way to die (traps, vehicles, NPCs, scientists, falling…) and every server event (helicopter, cargo ship, oil rigs…), in game and in Discord.",
    steps: ["Choose a Discord channel for PvE, PvP and Events messages.", "Open a group (Traps, Vehicles…) and edit the in-game and Discord messages, colour and pictures.", "Press Save all messages, then Send test to see one in Discord.", "Set up the Server events countdown so players can ask which events are running."],
    tips: ["Placeholders like {name} are filled in for you.", "Killers KOBAbot does not recognise yet are listed at the bottom, so they can be added."],
  },
  homes: {
    what: "Lets players save where they stand as their home and teleport back, from Discord or in game.",
    steps: ["Switch Home teleports on.", "Set the cooldown and combat lock in minutes.", "Choose whether teams get a shared home and who can set it.", "Rename the chat commands or add quick-chat phrases if you like."],
    tips: ["Players need a linked console account to use /home in Discord.", "In game they type !sethome, then !home to go back."],
  },
  automation: {
    what: "Timed in-game messages, Discord posts, kit and item drops and console command groups, plus gather and loot boosts and the skip-night vote.",
    steps: ["Press New task and choose In-game message, Kit or item drop, Command group or Discord post.", "Set how often it runs, or make a command group run only when you press Run now.", "Under Gather & loot boosts, start a boost now or add a weekly one (times are UTC).", "Turn on Skip night and choose how many votes are needed."],
    tips: ["A kit drop gives a kit you made on your server to everyone online. An item drop needs the item shortname, like scrap or rifle.ak.", "Boosts go up to 3x. When a boost ends, KOBAbot puts your normal rates back.", "Command groups take one console command per line.", "Your plan decides how many scheduled tasks you can have."],
  },
  battlepass: {
    what: "Battle pass ranks and rewards for your players, with regular and VIP rewards.",
    steps: ["Set the ranks and the XP each needs.", "Add rewards to each rank."],
    tips: [],
  },
  giveaways: {
    what: "Create and draw Discord giveaways.",
    steps: ["Enter a prize, the number of winners and how long it runs.", "Pick a channel and start it.", "Press End & draw to pick winners early."],
    tips: [],
  },
  shop: {
    what: "The KOBAbot shop players buy from with coins in Discord.",
    steps: ["Turn the shop on.", "Add products: kits, items or roles, with prices."],
    tips: ["Buy Kit Builder kits from koba.games/kit-builder and add them here."],
  },
  orders: {
    what: "Shop orders and their delivery status.",
    steps: ["Check queued orders.", "Deliver or refund an order."],
    tips: [],
  },
  economy: {
    what: "Your server's coins: what players earn and lose, the coins in circulation, and giving or taking coins from a member.",
    steps: ["Under Earn and penalty rates, set playtime pay and how often it pays, the Nitro booster multiplier, kill rewards and the death penalty.", "Press Save rates. KOBAbot uses the new values within a minute.", "To give or take coins, type a member's name, choose them from the list, enter an amount and press Give or Take."],
    tips: ["These rates are yours alone. Other servers using KOBAbot set their own.", "Playtime pay only goes to online members with a linked Xbox or PlayStation account.", "Coins in the bank are safe from the death penalty."],
  },
  store: {
    what: "Ads and featured items on your storefront.",
    steps: ["Choose what to feature and save."],
    tips: [],
  },
  discord: {
    what: "KOBAbot's settings for your Discord: channels, alerts and features.",
    steps: ["Pick the channels KOBAbot posts in.", "Turn alerts on or off."],
    tips: [],
  },
  teams: {
    what: "Team and clan roles in your Discord.",
    steps: ["Set up rank roles for teams."],
    tips: [],
  },
  audit: {
    what: "Every change made to your KOBAbot settings, game servers and console, and who made it.",
    steps: ["Search by name, setting or server.", "Filter by area or dates."],
    tips: ["Changes made with /config in Discord show here too."],
  },
  owner: {
    what: "Connect KOBAbot to your Discord, check it is online, run setup and manage your plan and billing.",
    steps: ["Add KOBAbot to your Discord and enter your Discord server ID.", "Check the bridge shows CONNECTED.", "Start a trial or buy a plan.", "Run the guided setup to create channels and roles."],
    tips: ["Pay monthly, every 3 or 6 months, yearly, or once for founder lifetime while slots last."],
  },
  account: {
    what: "Your account details, timezone and clock.",
    steps: ["Set your timezone and 12 or 24-hour clock, then save."],
    tips: [],
  },
  "public-page": {
    what: "The public page players see at your server link.",
    steps: ["Add a name, picture, banner and links.", "Choose what to show, then publish."],
    tips: [],
  },
  player: {
    what: "Your player home: coins, rewards and the servers you play on.",
    steps: ["Claim your daily reward.", "Link your console in My Servers to get rewards on your servers."],
    tips: [],
  },
  link: {
    what: "Link your Xbox or PlayStation to KOBA so servers know which player you are.",
    steps: ["Start the link and follow the steps in game.", "Once linked, your rewards and homes work on every KOBA server."],
    tips: [],
  },
  achievements: {
    what: "Badges you have earned across KOBA servers.",
    steps: [],
    tips: [],
  },
};

/** The dashboard tour. `target` is a CSS selector; `mobile` steps replace `desktop` ones on phones. */
export const TOUR = {
  desktop: [
    { target: "#nav", title: "Your menu", text: "Six areas: Home, Server, Players, Systems, Store and Discord. Each one remembers the page you were on." },
    { target: "#subtabs", title: "Pages in this area", text: "The pages of the area you are in. A small \"off\" tag means that system is switched off. Turn systems on or off in Server › Settings." },
    { target: "#page-title", title: "This page", text: "The page name and what it is for." },
    { target: "[data-help-btn]", title: "Help on every page", text: "Press ? on any page to see what it does and how to use it." },
    { target: "#refresh-btn", title: "Sync", text: "Refreshes everything from your server right now." },
    { target: "#user-menu-btn", title: "Your account", text: "Settings, the audit log and Sign out are in this menu." },
  ],
  mobile: [
    { target: "#tabbar", title: "Quick tabs", text: "Home, Server, Players and Store. Tap More for Systems, Discord and your account." },
    { target: "#subtabs", title: "Pages in this area", text: "Swipe these tabs to move between the pages of the area you are in." },
    { target: "#page-title", title: "This page", text: "The page name and what it is for." },
    { target: "[data-help-btn]", title: "Help on every page", text: "Tap ? on any page to see what it does and how to use it." },
  ],
};
