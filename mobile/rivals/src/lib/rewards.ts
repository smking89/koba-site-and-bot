// KOBA Points, free spins, card looks, profile boosts and streak shields. All earned by checking in, none sold.
import { api } from "./api";

export type LookKind = "frame" | "name" | "ring" | "background";
export type Look = { id: string; kind: LookKind; name: string; colors: string[] };
/** What a player has on, as colours (on every player card). */
export type CardLook = { frame?: string[]; name?: string; ring?: string[]; background?: string[] };
export type Pocket = { label: string; chance: number; icon: keyof typeof PRIZE_ICON };
export type RewardsState = {
  points: number;
  lifetime: number;
  spins: number;
  boosts: number;
  shields: number;
  boostUntil?: number;
  owned: string[];
  equipped: Partial<Record<LookKind, string>>;
  history: { at: number; label: string }[];
  looks: Look[];
  wheel: Pocket[];
};
export type Won = { type: "points" | "boost" | "shield" | "look"; amount?: number; look?: Look; label: string };

export const loadRewards = () => api<RewardsState>("/api/rewards");
export const spinWheel = () => api<{ index: number; won: Won; rewards: RewardsState }>("/api/rewards/spin", {});
export const equipLook = (kind: LookKind, id: string | null) => api<{ rewards: RewardsState }>("/api/rewards/equip", { kind, id });
export const startBoost = () => api<{ boostUntil: number; rewards: RewardsState }>("/api/rewards/boost", {});

export const KIND_LABEL: Record<LookKind, string> = { frame: "Card frames", name: "Name colours", ring: "Avatar rings", background: "Card backgrounds" };

/** The roulette wheel art (Super Casual Roulette kit) and the prize icons. */
export const WHEEL_ART = {
  edge: require("../../assets/roulette/edge.png"),
  innerShadow: require("../../assets/roulette/inner-shadow.png"),
  pocket: [require("../../assets/roulette/pocket-1.png"), require("../../assets/roulette/pocket-2.png")],
  border: require("../../assets/roulette/pocket-border.png"),
  pointer: require("../../assets/roulette/pointer.png"),
  button: require("../../assets/roulette/button.png"),
  glow: require("../../assets/roulette/glow.png"),
};
export const PRIZE_ICON = {
  coin: require("../../assets/roulette/icon-coin.png"),
  boost: require("../../assets/roulette/icon-boost.png"),
  look: require("../../assets/roulette/icon-look.png"),
  star: require("../../assets/roulette/icon-star.png"),
  shield: require("../../assets/roulette/icon-shield.png"),
  gem: require("../../assets/roulette/icon-gem.png"),
};
export const POINTS_ICON = PRIZE_ICON.coin;

export const n = (v: number) => v.toLocaleString("en-US");
