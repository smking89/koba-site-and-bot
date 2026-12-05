/**
 * Delivery commands for kits, offered as a menu so an owner never has to know
 * WebRCON. Every template names the player with {user} and the kit with {kit};
 * the service fills them in, and one choice covers every kit on the server.
 */
export const KIT_COMMAND_PRESETS = Object.freeze([
  {
    id: 'console',
    label: 'Console Edition (recommended)',
    description: 'kit givetoplayer "{kit}" "{user}"',
    template: 'kit givetoplayer "{kit}" "{user}"',
  },
  {
    id: 'give',
    label: 'Kit plugin: kit give',
    description: 'kit give "{user}" "{kit}"',
    template: 'kit give "{user}" "{kit}"',
  },
  {
    id: 'console-player-first',
    label: 'Console Edition, player first',
    description: 'kit givetoplayer "{user}" "{kit}"',
    template: 'kit givetoplayer "{user}" "{kit}"',
  },
]);

/** Select value that opens the advanced command box. */
export const CUSTOM_COMMAND_VALUE = '__custom__';

/** The preset a stored template belongs to, or null when it is a custom command. */
export function kitCommandPreset(template) {
  const value = String(template ?? '').trim() || KIT_COMMAND_PRESETS[0].template;
  return KIT_COMMAND_PRESETS.find((preset) => preset.template === value) ?? null;
}

/** Plain-text name for the delivery command shown in the panel. */
export function kitCommandLabel(template) {
  return kitCommandPreset(template)?.label ?? 'Custom command';
}
