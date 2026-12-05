// KOBA Points, free spins, card looks, profile boosts and streak shields. All earned by checking in, none sold.
import { api } from "./api";

export type LookKind = "frame" | "name" | "ring" | "background";
export type Look = { id: string; kind: LookKind; name: string; colors: string[] };
/** What a player has on, as colours (on every player card). */
export type CardLook = { frame?: string[]; name?: string; ring?: string[]; background?: string[] };
export type PrizeIcon = "coin" | "boost" | "look" | "star" | "shield" | "gem";
export type Pocket = { label: string; chance: number; icon: PrizeIcon };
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

/** The prize icon names; the wheel and the icons are drawn in components/RouletteWheel.tsx. */
export const PRIZE_ICON: Record<PrizeIcon, PrizeIcon> = {
  coin: "coin",
  boost: "boost",
  look: "look",
  star: "star",
  shield: "shield",
  gem: "gem",
};

export const n = (v: number) => v.toLocaleString("en-US");
