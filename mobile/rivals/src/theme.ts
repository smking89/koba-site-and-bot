// KOBA Rivals look: glossy, colourful game UI (deep navy, bright blue panels with gold rims, candy-coloured buttons),
// matching the rewards art in assets/kit.
export const color = {
  bg: "#0b1033",
  surface: "#16236b",
  surface2: "#1d2f86",
  border: "#3550c4",
  text: "#ffffff",
  soft: "#dbe4ff",
  muted: "#9fb0e8",
  faint: "#7083c9",
  red: "#ff3d5a",
  green: "#3ee08a",
  gold: "#ffcc33",
  blue: "#2fb8ff",
  purple: "#9b5cff",
  orange: "#ff9a1f",
};

/** Gradients for panels and buttons: light at the top, deeper at the bottom, like the kit's glossy pieces. */
export const gloss = {
  panel: ["#2a52d6", "#162a86"] as const,
  panelDark: ["#1b2c7c", "#111a55"] as const,
  blue: ["#5fd8ff", "#1c8ff0"] as const,
  red: ["#ff7a8f", "#e8173f"] as const,
  green: ["#6ef0a6", "#18b86a"] as const,
  gold: ["#ffe27a", "#f5a312"] as const,
  purple: ["#c08bff", "#7a3df0"] as const,
  grey: ["#8a93b8", "#5a6287"] as const,
};

export const font = {
  heading: "ChakraPetch_700Bold",
  body: "Roboto_400Regular",
  medium: "Roboto_500Medium",
  bold: "Roboto_700Bold",
};
