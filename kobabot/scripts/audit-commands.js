import { Collection, CommandInteractionOptionResolver } from 'discord.js';
import { initDatabase } from '../src/db/index.js';
import { loadRegistry } from '../src/core/loader.js';
import { registerLoaded, registry } from '../src/core/registry.js';
import { handleInteraction } from '../src/core/router.js';
import { KobaError } from '../src/core/errors.js';
import { ensureGuild } from '../src/db/repositories/guilds.js';

/**
 * Runs every slash command, and every subcommand, once through the real router as the server owner with no options
 * filled in. A command may refuse (missing option, nothing configured yet); it must never crash. A crash here is a
 * TypeError or ReferenceError inside the bot, which is what members would see as "Something went wrong".
 * Run it with DEVELOPER_IDS unset; the fake owner has every tier because they own the fake server.
 */
initDatabase({ path: ':memory:' });
const GUILD = '100000000000000001';
const OWNER = '200000000000000001';
ensureGuild({ id: GUILD, name: 'Audit Guild', icon: null });
registerLoaded(await loadRegistry());

const sent = [];
const fakeChannel = { id: '400000000000000001', name: 'general', isTextBased: () => true, send: async (p) => { sent.push(p); return { id: '1', edit: async () => null }; }, messages: { fetch: async () => new Collection() }, permissionsFor: () => ({ has: () => true }) };
const guild = {
  id: GUILD, name: 'Audit Guild', ownerId: OWNER, icon: null, memberCount: 1,
  channels: { cache: new Collection([[fakeChannel.id, fakeChannel]]), fetch: async (id) => (id ? fakeChannel : new Collection([[fakeChannel.id, fakeChannel]])), create: async () => fakeChannel },
  members: { cache: new Collection(), fetch: async () => new Collection(), me: { permissions: { has: () => true } } },
  roles: { cache: new Collection(), fetch: async () => new Collection(), everyone: { id: GUILD } },
  iconURL: () => null, fetchOwner: async () => null,
};
const user = { id: OWNER, username: 'owner', tag: 'owner#0001', bot: false, displayAvatarURL: () => 'https://koba.games/brand/koba-icon.png' };
const member = { id: OWNER, user, guild, displayName: 'Owner', roles: { cache: new Collection() }, permissions: { has: () => true, toArray: () => [] }, displayAvatarURL: user.displayAvatarURL };
guild.members.cache.set(OWNER, member);
const client = { user: { id: 'bot', tag: 'bot#0001', displayAvatarURL: user.displayAvatarURL }, guilds: { cache: new Collection([[GUILD, guild]]), fetch: async () => guild }, channels: { cache: new Collection(), fetch: async () => fakeChannel }, users: { fetch: async () => user }, ws: { ping: 42 }, isReady: () => true };

const role = { id: '300000000000000001', name: 'Role', toString: () => '<@&300000000000000001>', position: 1, editable: true };

/** The options Discord would send for this command path, shaped by discord.js's own resolver, so `.value` is an id for users, channels and roles exactly as live. */
function optionData(commandName, group, sub) {
  const json = registry.payloads.find((p) => p.name === commandName) ?? {};
  let node = json;
  if (group) node = (node.options ?? []).find((o) => o.name === group) ?? node;
  if (sub) node = (node.options ?? []).find((o) => o.name === sub) ?? node;
  const out = [];
  for (const o of node.options ?? []) {
    if (o.type === 1 || o.type === 2) continue;
    if (o.type === 3) out.push({ name: o.name, type: 3, value: o.choices?.[0]?.value ?? 'test' });
    else if (o.type === 4 || o.type === 10) out.push({ name: o.name, type: o.type, value: Math.min(o.max_value ?? 5, Math.max(o.min_value ?? 1, 5)) });
    else if (o.type === 5) out.push({ name: o.name, type: 5, value: false });
    else if (o.type === 6) out.push({ name: o.name, type: 6, value: OWNER, user: user, member });
    else if (o.type === 7) out.push({ name: o.name, type: 7, value: fakeChannel.id, channel: fakeChannel });
    else if (o.type === 8) out.push({ name: o.name, type: 8, value: role.id, role });
  }
  return out;
}

function interactionFor(commandName, group, sub, filled) {
  const state = { replied: false, deferred: false };
  const data = [];
  const inner = filled ? optionData(commandName, group, sub) : [];
  const wrapped = group ? [{ type: 2, name: group, options: [{ type: 1, name: sub, options: inner }] }] : sub ? [{ type: 1, name: sub, options: inner }] : inner;
  const options = new CommandInteractionOptionResolver(client, wrapped, { users: { [OWNER]: user }, members: {}, channels: {}, roles: {} });
  void data;
  const done = async (payload) => { state.replied = true; if (process.env.AUDIT_VERBOSE) console.log('   reply:', JSON.stringify(payload?.content ?? payload?.embeds?.[0]?.data?.title ?? payload?.embeds?.[0]?.title ?? Object.keys(payload ?? {})).slice(0, 110)); return { id: '5', edit: async () => null, createMessageComponentCollector: () => ({ on() {}, stop() {} }) }; };
  return {
    commandName, options, guild, guildId: GUILD, channel: fakeChannel, channelId: fakeChannel.id, user, member, client, locale: 'en-US', id: '9', token: 't',
    get replied() { return state.replied; }, get deferred() { return state.deferred; },
    isAutocomplete: () => false, isChatInputCommand: () => true, isMessageComponent: () => false, isModalSubmit: () => false, isButton: () => false, inGuild: () => true,
    reply: done, followUp: done, editReply: done, deleteReply: async () => null,
    deferReply: async () => { state.deferred = true; }, showModal: async () => { state.replied = true; },
    fetchReply: async () => ({ id: '5' }),
  };
}

const problems = [];
let ran = 0;
const outcomes = { replied: 0, refused: 0 };
for (const [name, command] of registry.commands) {
  const paths = [];
  if (command.subcommands?.size && !command.standalone) {
    for (const key of command.subcommands.keys()) { const [a, b] = key.split('/'); paths.push(b ? [a, b] : [null, a]); }
  } else paths.push([null, null]);
  for (const [group, sub] of paths) for (const filled of [true]) {
    ran += 1;
    const label = `/${name}${group ? ` ${group}` : ''}${sub ? ` ${sub}` : ''}${filled ? ' (options filled)' : ''}`;
    try {
      await Promise.race([handleInteraction(client, interactionFor(name, group, sub, filled)), new Promise((_, rej) => setTimeout(() => rej(new Error('timed out after 8s')), 8000))]);
      outcomes.replied += 1;
    } catch (error) {
      if (error instanceof KobaError) { outcomes.refused += 1; continue; }
      problems.push(`${label}: ${error?.name ?? 'Error'}: ${String(error?.message ?? error).split('\n')[0].slice(0, 160)}`);
    }
  }
}
console.log(`Ran ${ran} command runs: ${outcomes.replied} completed, ${outcomes.refused} refused politely.`);
if (problems.length) { console.log(`${problems.length} crashed:`); for (const p of problems) console.log(` - ${p}`); process.exitCode = 1; } else console.log('No command crashed.');
process.exit(process.exitCode ?? 0);
