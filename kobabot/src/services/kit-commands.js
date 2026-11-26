/**
 * The only console commands the Kit Builder may send: Rust Console's built-in kit manager. Anything else (and any quote,
 * semicolon or control character inside a value) is refused, so a Kit Builder connection cannot become a general console.
 * The site keeps a copy of this check (kit-rcon.ts); keep both in step.
 */
const NAME = String.raw`"[^"\\;\u0000-\u001f\u007f]{1,48}"`;
const SHORTNAME = String.raw`"?[a-z0-9][a-z0-9._-]{0,47}"?`;
const NUMBER = String.raw`"?\d{1,5}"?`;
const CONDITION = String.raw`"?(?:0(?:\.\d{1,3})?|1(?:\.0{1,3})?)"?`;
const CONTAINER = String.raw`"?(?:Main|Belt|Wear)"?`;

const KIT_COMMANDS = [
  new RegExp(String.raw`^kit list$`),
  new RegExp(String.raw`^kit (?:info|delete) ${NAME}$`),
  new RegExp(String.raw`^kit add ${NAME} ${SHORTNAME}(?: ${NUMBER}(?: ${CONDITION}(?: ${CONTAINER})?)?)?$`),
  new RegExp(String.raw`^kit remove ${NAME} ${NUMBER}$`),
  new RegExp(String.raw`^kit edit ${NAME} (?:changename|addgroup|removegroup) ${NAME}$`),
];

export function isKitCommand(command) {
  const text = String(command ?? '');
  return text.length <= 300 && KIT_COMMANDS.some((pattern) => pattern.test(text));
}
