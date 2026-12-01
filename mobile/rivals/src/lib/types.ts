// Data shapes from the KOBA API (same as the KOBA Rivals website).
export type Platform = "steam" | "xbox" | "playstation";
export type Family = "pc" | "console";
export type SocialKey = "discord" | "kick" | "twitch" | "youtube" | "website";
export type Socials = Partial<Record<SocialKey, string>>;

export type Player = {
  id: string;
  name: string;
  platform: Platform;
  online: boolean;
  bio: string;
  hours: number;
  kills: number;
  deaths: number;
  wipes: number;
  raids: number;
  exp: number;
  country: string;
  groupSize: string;
  score: number;
  level: number;
  region: string;
  tags: string[];
  socials: Socials;
  avatar?: string;
  /** Days in a row the player has checked in. */
  streak?: number;
  /** Card looks the player won and wears (colours). */
  look?: import("./rewards").CardLook;
};

export type Server = {
  id: string;
  name: string;
  family: Family;
  platforms: Platform[];
  region: string;
  mapSize: number;
  mapImage?: string;
  players?: number;
  maxPlayers: number;
  queue?: number;
  fps?: number;
  gather: string;
  wipeSchedule: string;
  lastWipeAt: number;
  hashtags: string[];
  wipeAt: number;
  socials: Socials;
  connect?: string;
};

export type MatchItem = { id: string; at: number; player: Player; last: { text: string; at: number; mine: boolean } | null; unread: number };
export type Matches = { matches: MatchItem[]; sent: Player[]; unread: number };
export type GifFile = { url: string; width: number; height: number };
export type Gif = { id: string; title: string; preview: GifFile; full: GifFile };
/** A chat message: text, a GIF (from KLIPY), or both. */
export type Message = { id: string; text: string; at: number; mine: boolean; gif?: GifFile & { id: string } };

export type Region = "na" | "eu" | "oce" | "asia-sa";
export type Group = "Solo" | "Duo" | "Trio" | "Quad" | "Zerg";

export type Profile = {
  gamertag: string;
  platform: Platform;
  region: Region;
  country: string;
  groupSize: Group;
  bio: string;
  tags: string[];
  socials: Socials;
  discoverable: boolean;
  showOnline: boolean;
  /** Other players can follow me. */
  allowFollows?: boolean;
  /** Show me on the player leaderboards. */
  leaderboard?: boolean;
  /** Who can invite me to a clan or team. */
  groupInvites?: "everyone" | "nobody";
};

export type Me = {
  profile: Profile | null;
  account: { name: string; username: string; email: string; kobaId: string; role: "player" | "owner"; hasPassword: boolean; linked: { discord: boolean; xbox: boolean }; avatar: string; createdAt: number };
  stats: { level: number; exp: number; kills: number; deaths: number; wipes: number; raids: number; hours: number; score: number };
  options: { tags: string[] };
};

export type Lifecycle = { status: "active" } | { status: "deactivated" | "deleted"; closedAt: number | null; purgeAt: number | null };

export const REGION_LABEL: Record<Region, string> = { na: "NA", eu: "EU", oce: "OCE", "asia-sa": "Asia / SA" };
export const PLATFORM_NAME: Record<Platform, string> = { playstation: "PlayStation", xbox: "Xbox", steam: "Steam" };
