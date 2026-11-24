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

/** The current KOBA flame mark, hosted with the site. Embed footers use it unless a white-label logo has been set. */
export const DEFAULT_BRAND_LOGO = 'https://koba.games/rivals/brand/koba-icon.png';
/** The old favicon that was uploaded to an image host and put in the .env file. It is never used any more. */
const RETIRED_LOGO = /i\.ibb\.co\/wZj01YTN|astro/i;

export function resolveBrandLogo({ wordmark = '', envLogo = '', runtime = '' } = {}) {
  const configured = validUrl(wordmark);
  if (configured) return configured;
  // The KOBA mark hosted with the site is the logo. An old logo address left in the .env file no longer overrides it;
  // a white-label wordmark (set with /white-label) still does.
  void envLogo;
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
  if (branding.name !== 'KOBAbot' && base.includes('KOBAbot')) {
    return base.replaceAll('KOBAbot', branding.name);
  }
  return base;
}

/** The green BETA tag. Discord footers are plain text, so the colour comes from the green circle. */
export const BETA_TAG = 'BETA';
const withBeta = (text) => (env.branding.beta && !String(text).includes(BETA_TAG) ? `${text} · ${BETA_TAG}` : text);

/** Footer text: an optional note followed by the copyright line, then the BETA tag while beta mode is on. */
export function brandFooter(note = null) {
  const copyright = getCopyright();
  if (!note) return withBeta(copyright);

  const brandName = getBrandName();
  // Footers are plain text: Discord shows markdown stars and custom emoji codes as they are.
  const text = String(note)
    .replaceAll(/<a?:\w+:\d+>/g, '')
    .replaceAll(/\*\*|__|`/g, '')
    .replaceAll(/\s{2,}/g, ' ')
    .replaceAll(/([–-])\s+(?=\d)/g, '$1')
    .trim()
    .replaceAll('KOBAbot', brandName);
  if (!text) return withBeta(copyright);
  if (text.includes('©')) return withBeta(text);
  return withBeta(`${text} · ${copyright}`);
}
