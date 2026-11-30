// Shared data shapes for the Rivals feed. Phase 1 fills them from mock data; later phases load them from the KOBA API.

export type Platform = "steam" | "xbox" | "playstation";
/** Rust PC or Rust Console Edition. */
export type Family = "pc" | "console";
export type FamilyFilter = Family | "all";
export type Mode = "rivals" | "servers";

/** The five social slots every card shows, in this order. A missing link shows a grey, disabled icon. */
export type SocialKey = "discord" | "kick" | "twitch" | "youtube" | "website";
export type Socials = Partial<Record<SocialKey, string>>;

export type GroupSize = "Solo" | "Duo" | "Trio" | "Quad" | "Zerg";

export type Player = {
  id: string;
  name: string;
  platform: Platform;
  online: boolean;
  bio: string;
  /** Hours played in Rust. */
  hours: number;
  kills: number;
  deaths: number;
  /** Wipes played. */
  wipes: number;
  raids: number;
  /** Rivals XP, which sets the level. */
  exp: number;
  /** ISO country code for the flag. */
  country: string;
  groupSize: GroupSize;
  /** Competitive Rivals Score (skill). Separate from XP. */
  score: number;
  /** Account level from Rivals XP. */
  level: number;
  region: string;
  tags: string[];
  socials: Socials;
  /** Photo URL; without one the card shows a plain silhouette. */
  avatar?: string;
  /** Demo only: whether this player already wants to match with you. */
  likesYou?: boolean;
};

export type Server = {
  id: string;
  name: string;
  family: Family;
  /** Console servers list both consoles; PC servers list Steam. */
  platforms: Platform[];
  region: string;
  mapSize: number;
  /** Seed for the map picture until the owner uploads one. */
  mapSeed: number;
  /** The owner's own map picture, uploaded in the Business dashboard. */
  mapImage?: string;
  /** The owner's link to their map on RCE Maps (console) or Just Wiped (PC). */
  mapUrl?: string;
  /** Live numbers, once the server is connected; missing until then. */
  players?: number;
  maxPlayers: number;
  queue?: number;
  fps?: number;
  /** Gather rate as players say it: "1x", "2x", "5x". */
  gather: string;
  /** How often it wipes, e.g. "Weekly", "Monthly". */
  wipeSchedule: string;
  /** Last wipe, as a timestamp in ms. */
  lastWipeAt: number;
  /** Up to four. */
  hashtags: string[];
  /** Next wipe, as a timestamp in ms. */
  wipeAt: number;
  socials: Socials;
  connect: string;
  /** The server's public KOBA page, e.g. /koba-eu. */
  page?: string;
};

export type Sponsored<T> = T & { sponsored: { by: string } };
