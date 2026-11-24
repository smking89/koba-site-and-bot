import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import { AttachmentBuilder } from 'discord.js';
import { getRankIconForGuild } from '../db/repositories/clan-ranks.js';
import { badgeIconPath, iconAttachment, iconUrl, hasBadgeIcon } from './badge-assets.js';

/**
 * Resolves a stored clan-rank icon. Built-ins are keys like rank-1-25; clan
 * uploads are upload:<id> and may still be pending owner approval.
 */
export function resolveRankIcon(guildId, icon) {
  const value = String(icon ?? '');
  if (value.startsWith('upload:')) {
    const row = getRankIconForGuild(guildId, value.slice('upload:'.length));
    if (row?.status === 'approved' && row.file && existsSync(row.file)) {
      return {
        key: value,
        file: row.file,
        name: basename(row.file),
        url: `attachment://${basename(row.file)}`,
        builtIn: false,
        status: row.status,
      };
    }
    return null;
  }

  const key = hasBadgeIcon(value) ? value : 'member';
  return {
    key,
    file: badgeIconPath(key),
    name: `${key}.png`,
    url: iconUrl(key),
    builtIn: true,
    status: 'approved',
  };
}

export function rankIconAttachment(guildId, icon) {
  const resolved = resolveRankIcon(guildId, icon);
  if (resolved && !resolved.builtIn) return new AttachmentBuilder(resolved.file, { name: resolved.name });
  return iconAttachment(resolved?.key ?? 'member');
}

export function rankIconUrl(guildId, icon) {
  return resolveRankIcon(guildId, icon)?.url ?? iconUrl('member');
}

export function rankIconFile(guildId, icon) {
  const resolved = resolveRankIcon(guildId, icon);
  return resolved ? { file: resolved.file, name: resolved.name, url: resolved.url } : null;
}
