import { env } from './env.js';
import { getBranding } from '../db/repositories/branding.js';

/**
 * Branding for embeds, dashboard headers and public pages.
 *
 * The database is the source of truth once /white-label has been used; env
 * values remain the boot/default fallback so an existing deployment keeps its
 * footer logo even before the operator updates the new setting.
 */

let runtimeLogoUrl = '';

function validUrl(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

export function setBrandLogoUrl(url) {
  runtimeLogoUrl = validUrl(url);
  return runtimeLogoUrl;
}

export function getBrandingConfig() {
  return getBranding();
}

export function getBrandName() {
  return getBranding().name;
}

export function getBrandFaviconUrl() {
  return getBranding().faviconUrl;
}

export function getBrandWordmarkUrl() {
  return getBranding().wordmarkUrl;
}

/** The current KOBA flame mark, hosted with the site. Embed footers use it unless /white-label or BRAND_LOGO_URL sets another. */
export const DEFAULT_BRAND_LOGO = 'https://koba.games/assets/koba-icon-192.png';
/** The old favicon that was uploaded to an image host and put in the .env file. It is never used any more. */
const RETIRED_LOGO = /i\.ibb\.co\/wZj01YTN|astro/i;

export function resolveBrandLogo({ wordmark = '', envLogo = '', runtime = '' } = {}) {
  const configured = validUrl(wordmark);
  if (configured) return configured;
  // BRAND_LOGO_URL comes next. A retired logo left in an old .env file is skipped.
  const fromEnv = validUrl(envLogo);
  if (fromEnv && !RETIRED_LOGO.test(fromEnv)) return fromEnv;
  return DEFAULT_BRAND_LOGO || validUrl(runtime);
}

export function getBrandLogoUrl() {
  return resolveBrandLogo({ wordmark: getBrandWordmarkUrl(), envLogo: env.branding.logoUrl, runtime: runtimeLogoUrl });
}

export function getBrandColor() {
  const hex = getBranding().colors.brand;
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return Number.isFinite(value) ? value : 0xe62127;
}

export function getCopyright() {
  const branding = getBranding();
  const base = env.branding.copyright;
  // A white-label server shows its own name in the copyright line instead of KOBA (or an older KOBAbot line).
  if (branding.name !== 'KOBAbot' && /\bKOBA(bot)?\b/.test(base)) {
    return base.replace(/\bKOBA(bot)?\b/g, branding.name);
  }
  return base.replaceAll('KOBAbot', 'KOBA');
}

/**
 * Footer text. Footers read only the copyright line ("© 2026 KOBA. All rights reserved."): no panel names, poll
 * ids or other notes. Notes are still kept, out of sight, by buildEmbed (see footerKey in ui/embeds.js), so the
 * bot can find its own panels and posts. An owner's own footer line with a © in it (rules, welcome) shows as written.
 */
export function brandFooter(note = null) {
  const copyright = getCopyright();
  if (!note || !String(note).includes('©')) return copyright;
  return footerNote(note) || copyright;
}

/** A note as plain text, the way it is kept out of sight in the footer. */
export function footerNote(note = null) {
  if (!note) return '';

  const brandName = getBrandName();
  // Footers are plain text: Discord shows markdown stars and custom emoji codes as they are.
  const text = String(note)
    .replaceAll(/<a?:\w+:\d+>/g, '')
    .replaceAll(/\*\*|__|`/g, '')
    .replaceAll(/\s{2,}/g, ' ')
    .replaceAll(/([–-])\s+(?=\d)/g, '$1')
    .trim()
    .replaceAll('KOBAbot', brandName);
  return text;
}
