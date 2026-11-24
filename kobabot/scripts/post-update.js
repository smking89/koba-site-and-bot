/**
 * Pushes one release note to the official guild's updates channel through the
 * running bot's local bridge. Used by deploy scripts and the website:
 *   node scripts/post-update.js <id> <source> "<title>" "<body>" [https-url]
 */
import 'dotenv/config';

const [id, source, title, body, url] = process.argv.slice(2);
if (!id || !title || !body) {
  console.error('usage: node scripts/post-update.js <id> <kobabot|website|community> "<title>" "<body>" [url]');
  process.exit(1);
}
const secret = process.env.BRIDGE_SECRET || '';
const port = Number(process.env.BRIDGE_PORT) || 8791;
const response = await fetch(`http://127.0.0.1:${port}/v1/official-updates`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
  body: JSON.stringify({ id, source, title, body, url }),
});
const result = await response.json().catch(() => ({}));
console.log(response.ok ? (result.posted ? 'Posted.' : 'Already posted.') : `Failed: ${result.error ?? response.status}`);
process.exit(response.ok ? 0 : 1);
