/**
 * Console Edition quick-chat phrases, grouped the way the game shows them.
 *
 * `id` is the console token a bind matches (case-insensitive substring of the
 * chat line); `label` is the plain text admins pick from. Kit names never
 * appear here, so the panel stays readable and the raw bind stays internal.
 */
const GROUP_NEED = 'I need…';
const GROUP_HAVE = 'I have…';
const GROUP_ACTIVITIES = 'Activities';

const group = (label, prefix, entries) => ({
  label,
  phrases: entries.map(([id, text]) => ({
    id: `${prefix} ${id}`.toLowerCase(),
    label: text,
    group: label,
  })),
});

export const QUICK_CHAT_GROUPS = Object.freeze([
  group(GROUP_NEED, 'd11_quick_chat_i_need_phrase_format', [
    ['scrap', 'I need Scrap'],
    ['low_grade_fuel', 'I need Low Grade Fuel'],
    ['food', 'I need Food'],
    ['water', 'I need Water'],
    ['wood', 'I need Wood'],
    ['stones', 'I need Stones'],
    ['metal_fragments', 'I need Metal Fragments'],
    ['high_quality_metal', 'I need High Quality Metal'],
  ]),
  group(GROUP_HAVE, 'd11_quick_chat_i_have_phrase_format', [
    ['d11_scrap', 'I have Scrap'],
    ['d11_low_grade_fuel', 'I have Low Grade Fuel'],
    ['d11_food', 'I have Food'],
    ['d11_water', 'I have Water'],
    ['d11_hunting_bow', 'I have Hunting Bow'],
    ['d11_pickaxe', 'I have Pickaxe'],
    ['d11_hatchet', 'I have Hatchet'],
    ['d11_high_quality_metal', 'I have High Quality Metal'],
  ]),
  group(GROUP_ACTIVITIES, 'd11_quick_chat_activities_phrase_format', [
    ['d11_stone', "I'm going for Stone"],
    ['d11_wood', "I'm going for Wood"],
    ['d11_metal', "I'm going for Metal"],
    ['d11_food', "I'm going for Food"],
    ['d11_water', "I'm going for Water"],
    ['d11_scrap', "I'm going for Scrap"],
    ['d11_metal_fragments', "I'm going for Metal Fragments"],
    ['d11_medicine', "I'm going for Medicine"],
  ]),
]);

export const QUICK_CHAT_PHRASES = Object.freeze(QUICK_CHAT_GROUPS.flatMap((entry) => entry.phrases));

/** Select value that clears a kit's bind. */
export const UNBIND_VALUE = '__unbind__';

const byId = new Map(QUICK_CHAT_PHRASES.map((phrase) => [phrase.id, phrase]));
const byLabel = new Map(QUICK_CHAT_PHRASES.map((phrase) => [phrase.label.trim().toLowerCase(), phrase]));

const normalise = (value) => String(value ?? '').trim().toLowerCase();

/**
 * The catalogue entry for a stored bind, or null for a typed word. Both the
 * console code and the plain-text label resolve, so a phrase typed into a box
 * ("I need Scrap") is stored as the code that actually matches the chat line.
 */
export function quickChatPhrase(bind) {
  const value = normalise(bind);
  return byId.get(value) ?? byLabel.get(value) ?? null;
}

/**
 * Plain text for a stored bind: the quick-chat label when the bind is one of
 * the catalogue phrases, otherwise the bind itself (a typed word like `!kit`).
 */
export function quickChatLabel(bind) {
  const id = normalise(bind);
  if (!id) return '';
  const exact = byId.get(id);
  if (exact) return exact.label;
  // Older installs saved short codes such as `d11_quick_chat_food`; still readable.
  const partial = QUICK_CHAT_PHRASES.find((phrase) => phrase.id.includes(id) || id.includes(phrase.id));
  return partial ? partial.label : String(bind).trim();
}
