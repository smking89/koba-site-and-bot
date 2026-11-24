import { ValidationError } from '../core/errors.js';

/**
 * Downloads a Discord attachment. discord.js's Attachment is only a description (url, size, content type); the file itself
 * has to be fetched from the CDN, and only from Discord's own hosts.
 */
export async function downloadAttachment(attachment, { maxBytes = 8 * 1024 * 1024, timeoutMs = 15000 } = {}) {
  const url = String(attachment?.url ?? '');
  let host = '';
  try { host = new URL(url).hostname; } catch { /* checked below */ }
  if (!/(^|\.)(discordapp\.com|discordapp\.net|discord\.com)$/i.test(host)) throw new ValidationError('That attachment could not be read. Upload the image directly in Discord.');
  if (Number(attachment.size) > maxBytes) throw new ValidationError('That file is too large.');
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) }).catch(() => null);
  if (!response?.ok) throw new ValidationError('Discord would not let me download that attachment. Try uploading it again.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) throw new ValidationError('That file is too large.');
  return buffer;
}
