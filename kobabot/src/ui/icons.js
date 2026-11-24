import { env } from '../config/env.js';

/**
 * Discord application emojis made from KOBA's own artwork (assets/icons).
 *
 * These are the only icons the bot puts in messages: Unicode emojis are never
 * used. Each id comes from the environment (APP_ICON_XBOX=123…), so nothing is
 * hard-coded and a deployment without ids simply shows words. Upload the art
 * with `npm run app-icons`.
 */
export const APP_ICONS = Object.freeze(Object.keys(env.appIcons));

/** The application emoji's name on Discord. */
export const appIconName = (name) => `koba_${name}`;

/** { id, name } for a button or select option, or null when no id is configured. */
export function appIcon(name) {
  if (!APP_ICONS.includes(name)) throw new Error(`Unknown app icon: ${name}`);
  const id = env.appIcons[name];
  return id ? { id, name: appIconName(name) } : null;
}

/** The icon for embed text followed by a space, or an empty string. Not for labels or footers: Discord shows the raw code there. */
export function iconText(name) {
  const icon = appIcon(name);
  return icon ? `<:${icon.name}:${icon.id}> ` : '';
}
