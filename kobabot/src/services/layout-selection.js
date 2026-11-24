import { normalizeStructureName } from './template-builder.js';

/**
 * The owner's manual layout choices for a template: which categories, channels
 * and panels are switched on (green) or off (red), and where each panel goes.
 *
 * Everything is stored by name, never by Discord id, so nobody has to look an
 * id up. The draft lives in memory for the confirm flow; a restart simply
 * resets the toggles to "everything on".
 */

const TTL_MS = 2 * 60 * 60 * 1000;
const drafts = new Map();
const keyOf = normalizeStructureName;
const draftKey = (guildId, userId, templateId) => `${guildId}:${userId}:${String(templateId).replace(/^preset:/, 'preset-')}`;

export function emptySelection() {
  return { offCategories: new Set(), offChannels: new Set(), offPanels: new Set(), destinations: new Map(), category: null, page: 0, view: 'layout' };
}

export function getSelection(guildId, userId, templateId) {
  const now = Date.now();
  for (const [key, entry] of drafts) if (now - entry.at > TTL_MS) drafts.delete(key);
  const key = draftKey(guildId, userId, templateId);
  let entry = drafts.get(key);
  if (!entry) {
    entry = { at: now, selection: emptySelection() };
    drafts.set(key, entry);
  }
  entry.at = now;
  return entry.selection;
}

export function clearSelection(guildId, userId, templateId) {
  drafts.delete(draftKey(guildId, userId, templateId));
}

export function toggleSet(set, value) {
  if (set.has(value)) set.delete(value);
  else set.add(value);
  return !set.has(value); // true = now on
}

/** Plain-object view used by apply: no Sets, safe to pass around and test. */
export function selectionToOptions(selection) {
  if (!selection) return null;
  return {
    offCategories: [...selection.offCategories],
    offChannels: [...selection.offChannels],
    offPanels: [...selection.offPanels],
    destinations: Object.fromEntries(selection.destinations),
  };
}

export function selectionIsDefault(selection) {
  return !selection || (selection.offCategories.size === 0 && selection.offChannels.size === 0 && selection.offPanels.size === 0 && selection.destinations.size === 0);
}

/**
 * Removes everything the owner switched off. A category that is off takes its
 * channels with it. Panels aimed at a removed channel are dropped from the
 * explicit list so they land in their own home channel instead (unless the
 * panel itself is off).
 */
export function applyLayoutSelection(template, options) {
  if (!options) return { template, skipPanels: [], destinations: {} };
  const offCategories = new Set((options.offCategories ?? []).map(keyOf));
  const offChannels = new Set((options.offChannels ?? []).map(keyOf));
  const categories = (template.categories ?? []).filter((entry) => !offCategories.has(keyOf(entry.name)));
  const channels = (template.channels ?? []).filter((entry) => {
    if (offChannels.has(keyOf(entry.name))) return false;
    return !(entry.parentName && offCategories.has(keyOf(entry.parentName)));
  });
  const kept = new Set(channels.map((entry) => keyOf(entry.name)));
  const panels = (template.panels ?? []).filter((entry) => kept.has(keyOf(entry.channelName ?? entry.channel)));
  return {
    template: { ...template, categories, channels, panels },
    skipPanels: options.offPanels ?? [],
    destinations: options.destinations ?? {},
  };
}
