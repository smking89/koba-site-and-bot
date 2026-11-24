import { ValidationError } from '../core/errors.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { CONFIG_SECTIONS } from '../config/settings-schema.js';
import { getPath } from '../utils/object.js';
import { parseHexColor } from '../utils/parse.js';

/**
 * The bot's own /config sections, editable from the site. Anything that touches money, payments, staff
 * powers or shared networks stays in Discord, and every role must be one the bot can safely hand out.
 */

const HIDDEN_SECTIONS = new Set(['checkout', 'giveaway-portal', 'partnerships', 'backup', 'staff']);
const HIDDEN_PATH = /^(access\.|economy\.scope$|lfg\.scope$|economy\.partnerNetworkId$)|checkoutUrl|tip4serv|webhook|token|secret/i;
const SNOWFLAKE = /^\d{15,25}$/;

export const visibleFields = (section) => section.fields.filter((field) => !HIDDEN_PATH.test(field.path));
export const visibleSections = () => Object.entries(CONFIG_SECTIONS).filter(([id]) => !HIDDEN_SECTIONS.has(id)).map(([id, section]) => ({ id, ...section, fields: visibleFields(section) })).filter((s) => s.fields.length > 0);

const shown = (value, field) => (field.type === 'text' && value !== null && typeof value === 'object' ? JSON.stringify(value) : value ?? (field.type === 'boolean' ? false : field.multiple ? [] : ''));

export function configView(guildId) {
  const settings = getGuildSettings(guildId);
  return visibleSections().map((section) => ({
    id: section.id,
    label: section.label,
    description: section.description,
    fields: section.fields.map((field) => ({
      path: field.path,
      label: field.label,
      type: field.type,
      help: field.help || null,
      options: field.options || null,
      min: field.min ?? null,
      max: field.max ?? null,
      multiple: Boolean(field.multiple),
      value: shown(getPath(settings, field.path), field),
    })),
  }));
}

async function coerce(guild, field, raw, current) {
  switch (field.type) {
    case 'boolean':
      return raw === true || raw === 'true';
    case 'number': {
      const n = Number(raw);
      const min = field.min ?? 0;
      const max = field.max ?? Number.MAX_SAFE_INTEGER;
      if (!Number.isInteger(n) || n < min || n > max) throw new ValidationError(`${field.label} must be a whole number from ${min} to ${max}.`);
      return n;
    }
    case 'select': {
      if (!(field.options ?? []).some((option) => option.value === raw)) throw new ValidationError(`Choose a value for ${field.label} from the list.`);
      return raw;
    }
    case 'channel': {
      if (raw === '' || raw === null) return null;
      if (!SNOWFLAKE.test(String(raw))) throw new ValidationError(`Choose a channel for ${field.label}.`);
      const channel = await guild.channels.fetch(String(raw)).catch(() => null);
      if (!channel) throw new ValidationError(`That channel for ${field.label} no longer exists.`);
      return String(raw);
    }
    case 'role': {
      const ids = field.multiple ? (Array.isArray(raw) ? raw : []) : raw ? [raw] : [];
      if (ids.length > 25) throw new ValidationError(`Choose at most 25 roles for ${field.label}.`);
      for (const id of ids) {
        if (!SNOWFLAKE.test(String(id))) throw new ValidationError(`Choose valid roles for ${field.label}.`);
        const role = guild.roles.cache.get(String(id));
        const problem = roleProblem(guild, role);
        if (problem) throw new ValidationError(problem);
      }
      return field.multiple ? ids.map(String) : ids[0] ? String(ids[0]) : null;
    }
    case 'color': {
      const value = String(raw ?? '').trim();
      parseHexColor(value);
      return value.startsWith('#') ? value : `#${value}`;
    }
    case 'json': {
      try {
        return JSON.parse(String(raw));
      } catch {
        throw new ValidationError(`${field.label} is not valid JSON.`);
      }
    }
    default: {
      const value = String(raw ?? '').trim().slice(0, 4000);
      if (current !== null && typeof current === 'object') {
        try {
          return JSON.parse(value);
        } catch {
          throw new ValidationError(`${field.label} must be valid JSON.`);
        }
      }
      return value.replaceAll('@everyone', '@​everyone').replaceAll('@here', '@​here');
    }
  }
}

function roleProblem(guild, role) {
  if (!role) return 'That role no longer exists.';
  if (role.id === guild.id) return 'The @everyone role cannot be used here.';
  if (role.managed) return `"${role.name}" is managed by an integration and cannot be used.`;
  return null;
}

/** Validates every changed field first, then writes them all, so a bad value saves nothing. */
export async function saveSection({ guild, sectionId, values, actorId }) {
  const section = visibleSections().find((entry) => entry.id === sectionId);
  if (!section) throw new ValidationError('That settings section is not available here.');
  const settings = getGuildSettings(guild.id);
  const entries = Object.entries(values && typeof values === 'object' ? values : {});
  if (entries.length === 0) throw new ValidationError('Nothing to save.');
  const writes = [];
  for (const [path, raw] of entries) {
    const field = section.fields.find((entry) => entry.path === path);
    if (!field) throw new ValidationError('Unknown setting.');
    writes.push([path, await coerce(guild, field, raw, getPath(settings, path))]);
  }
  for (const [path, value] of writes) patchGuildSetting(guild.id, path, value, { actorId });
  return { saved: writes.length };
}

/** Read-only look at the game servers the bot is connected to, with live numbers and wipe schedules. */
export function serversView(guild, { servers, live, wipes, manager }) {
  const stats = new Map(live.map((row) => [row.server_id, row]));
  return servers.map((server) => {
    const stat = stats.get(server.id);
    const info = manager?.serverInfo?.(server.id) ?? null;
    const connection = manager?.connections?.get?.(server.id);
    const fresh = stat && Date.now() - Number(stat.updated_at) < 120_000;
    return {
      id: server.id,
      label: server.label,
      enabled: Boolean(server.enabled),
      connected: Boolean(connection?.connected),
      players: fresh ? Number(stat.players) : info?.players ?? null,
      maxPlayers: fresh ? stat.max_players ?? null : info?.maxPlayers ?? null,
      queue: fresh ? Number(stat.queue) : info?.queue ?? 0,
      wipes: wipes
        .filter((wipe) => wipe.server_id === server.id)
        .map((wipe) => ({ id: wipe.id, name: wipe.name, type: wipe.wipe_type, everyHours: Number(wipe.interval_hours), nextWipeAt: wipe.next_wipe_at ? new Date(Number(wipe.next_wipe_at)).toISOString() : null })),
    };
  });
}
