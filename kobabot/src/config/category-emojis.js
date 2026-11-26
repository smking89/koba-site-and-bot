/**
 * Emojis at the start of category names in the official layout (📌 𝐈𝐍𝐅𝐎).
 *
 * KOBA never puts Unicode emojis in its own messages or buttons. Category names are the one exception the owner chose, and they
 * live only in this file, which the smoke check allows. Emojis are ignored when names are compared, so changing one here never
 * makes a server look like it is missing a category.
 */
export const CATEGORY_EMOJI = Object.freeze({
  info: '📌',
  ops: '🤖',
  global: '🌍',
  rust: '🦀',
  community: '💬',
  shop: '🛒',
  staff: '🛡️',
});
