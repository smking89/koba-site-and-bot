import { getGuildSettings } from '../db/repositories/guilds.js';
import { listServers } from '../db/repositories/servers.js';

/**
 * Runs one scheduled task or command group.
 *   command    one or more console commands (payload.commands, or the legacy single `command`)
 *   say        an in-game chat message (`say <message>`)
 *   broadcast  a Discord message in a channel
 * payload.serverId picks the game server: a server id, or "all". Tasks saved before this existed have no serverId
 * and keep running on the Discord's first connected server.
 */

/** One console line, safe to send: no line breaks or separators that would start a second command. */
export const singleLine = (value, max = 400) => String(value ?? '').replace(/[\r\n;\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function targets(task, payload, manager) {
  if (!payload.serverId) {
    const connection = manager?.connectionFor?.(task.guild_id);
    return connection ? [connection] : [];
  }
  const servers = listServers(task.guild_id).filter((server) => payload.serverId === 'all' || server.id === payload.serverId);
  return servers.map((server) => manager?.connections?.get?.(server.id)).filter((connection) => connection?.connected);
}

/** A kit or item for everyone online (`kit giveall` / `inventory.giveall`), then the announcement if one is set. */
export function dropLines(payload) {
  const lines = [];
  if (payload.dropKind === 'kit' && /^[^"\\;\u0000-\u001f\u007f]{1,48}$/.test(String(payload.kit ?? ''))) lines.push(`kit giveall "${payload.kit}"`);
  if (payload.dropKind === 'item' && /^[a-z0-9][a-z0-9._-]{0,47}$/.test(String(payload.item ?? ''))) {
    const amount = Math.max(1, Math.min(10000, Math.trunc(Number(payload.amount) || 1)));
    lines.push(`inventory.giveall "${payload.item}" ${amount}`);
  }
  if (lines.length && payload.announce) lines.push(`say ${singleLine(payload.announce, 240)}`);
  return lines;
}

export async function runTask(task, { client, manager }) {
  const payload = (() => {
    try {
      return task.payload ? JSON.parse(task.payload) : {};
    } catch {
      return {};
    }
  })();
  if (!['command', 'say', 'broadcast', 'drop'].includes(task.kind)) return { ok: false, sent: 0, problem: `Unknown task kind "${task.kind}".` };
  if (task.kind === 'broadcast') {
    const channelId = payload.channelId ?? getGuildSettings(task.guild_id).channels.broadcasts;
    const channel = channelId ? await client?.channels?.fetch?.(channelId).catch(() => null) : null;
    if (!channel?.isTextBased?.()) return { ok: false, sent: 0, problem: 'The Discord channel is missing.' };
    const sent = await channel.send({ content: String(payload.content ?? task.command ?? '').slice(0, 2000), allowedMentions: { parse: [] } }).catch(() => null);
    return { ok: Boolean(sent), sent: sent ? 1 : 0 };
  }
  const lines = task.kind === 'drop'
    ? dropLines(payload)
    : task.kind === 'say'
    ? [`say ${singleLine(payload.message ?? task.command, 240)}`]
    : (Array.isArray(payload.commands) && payload.commands.length ? payload.commands : [task.command]).map((line) => singleLine(line)).filter(Boolean);
  const connections = targets(task, payload, manager);
  if (!connections.length) return { ok: false, sent: 0, problem: 'No game server for this task is connected.' };
  let sent = 0;
  for (const connection of connections) {
    for (const line of lines) {
      try {
        await connection.send(line);
        sent += 1;
      } catch {
        // One server refusing a line must not stop the rest of the group.
      }
    }
  }
  return { ok: sent > 0, sent, servers: connections.length };
}
