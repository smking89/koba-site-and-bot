// KOBA Rivals look: the rewards kit's glossy style on one calm palette.
// Deep navy (near black) background, blue only for panels, KOBA red for actions and the active tab (it matches the
// logo), gold only for rewards (streaks, KOBA Score, badges), green for "yes / done". No purple or pink.
export const color = {
  bg: "#050d22",
  surface: "#111a3d",
  surface2: "#17224d",
  border: "#25336b",
  text: "#ffffff",
  soft: "#d7dbe6",
  muted: "#9aa1b5",
  faint: "#6b7286",
  red: "#f80801",
  green: "#2fd27a",
  gold: "#ffc531",
  blue: "#3b82f6",
};

/** Gradients for panels and buttons: light at the top, deeper at the bottom, like the kit's glossy pieces. */
export const gloss = {
  panel: ["#1d3a9e", "#13235f"] as const,
  panelDark: ["#151f4a", "#0d1433"] as const,
  red: ["#ff4b3e", "#d40800"] as const,
  green: ["#4fe395", "#16a85b"] as const,
  gold: ["#ffe17a", "#f0a10f"] as const,
  blue: ["#4f94ff", "#1f5fd6"] as const,
  grey: ["#6f7790", "#4a5169"] as const,
};

export const font = {
  heading: "ChakraPetch_700Bold",
  /** Chunky lettering for big moments only (MATCH!, DAY 3!, badge unlocks). */
  display: "LilitaOne_400Regular",
  body: "Roboto_400Regular",
  medium: "Roboto_500Medium",
  bold: "Roboto_700Bold",
};
