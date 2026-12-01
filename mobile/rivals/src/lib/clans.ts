// Clans and teams, following, blocking and leaderboards: what the app asks koba.games for.
import { api } from "./api";
import type { Player } from "./types";

export type GroupKind = "clan" | "team";
export type Perm = "invite" | "requests" | "remove" | "promote" | "code" | "edit" | "teams";
export type GroupRank = { id: string; name: string; icon: number; level: number; perms: Perm[] };
/** What a rank can be allowed to do, in the order the leader sees them. "teams" is for clans only. */
export const PERMS: { key: Perm; label: string; clanOnly?: boolean }[] = [
  { key: "invite", label: "Invite players" },
  { key: "requests", label: "Accept join requests" },
  { key: "promote", label: "Promote and demote" },
  { key: "remove", label: "Remove members" },
  { key: "code", label: "Make a new join code" },
  { key: "edit", label: "Edit name, tag, picture and about" },
  { key: "teams", label: "Accept and remove teams", clanOnly: true },
];
export const GROUP_CAP: Record<GroupKind, number> = { clan: 50, team: 6 };
export type GroupMember = Player & { rankId: string; leader: boolean; you: boolean; joinedAt: number };
export type GroupSummary = { id: string; kind: GroupKind; name: string; tag: string; avatar?: string; region: string; size: number; cap: number; score: number; following: boolean; requested: boolean };
export type GroupView = GroupSummary & {
  about: string;
  regionKey: string;
  followers: number;
  ranks: GroupRank[];
  members: GroupMember[];
  me: { rankId: string; leader: boolean; manage: boolean; perms: Perm[] } | null;
  code?: string;
  invited: boolean;
  requests?: Player[];
  invites?: number;
  teams?: GroupSummary[];
  teamRequests?: GroupSummary[];
  clan?: GroupSummary;
  clanRequested?: GroupSummary;
};
export type Mine = { clan: GroupView | null; team: GroupView | null; invites: GroupSummary[] };
export type BoardRow = { place: number } & Partial<Player> & Partial<GroupSummary> & { id: string; name: string; score: number; clanTag?: string; tag?: string };
export type Board = { board: "players" | "clans" | "teams"; region: string; rows: BoardRow[]; me: BoardRow | null };

export const KIND_WORD: Record<GroupKind, { one: string; One: string }> = { clan: { one: "clan", One: "Clan" }, team: { one: "team", One: "Team" } };
export const REGIONS = [
  { key: "global", label: "Global" },
  { key: "na", label: "NA" },
  { key: "eu", label: "EU" },
  { key: "oce", label: "OCE" },
  { key: "asia-sa", label: "Asia / SA" },
] as const;

export const loadMine = () => api<Mine>("/api/rivals/groups/mine");
export const loadGroup = (id: string) => api<{ group: GroupView }>(`/api/rivals/groups/${id}`);
export const createGroup = (body: { kind: GroupKind; name: string; tag: string; region: string; cap: number; about: string }) => api<{ group: GroupView }>("/api/rivals/groups", body);
export const joinWithCode = (code: string, kind?: GroupKind) => api<{ group: GroupView }>("/api/rivals/groups/code", { code, kind });
export const searchGroups = (kind: GroupKind, q: string) => api<{ groups: GroupSummary[] }>(`/api/rivals/groups/search?kind=${kind}&q=${encodeURIComponent(q)}`);
/** Every change to a group goes through here; the reply has the group as it is now (null when it was closed). */
export const groupAction = (id: string, action: string, body: Record<string, unknown> = {}) => api<{ group: GroupView | null; code?: string }>(`/api/rivals/groups/${id}/${action}`, body);
export const setFollow = (kind: "player" | GroupKind, id: string, on: boolean) => api("/api/rivals/follow", { kind, id, on });
export const loadFollowing = () => api<{ players: Player[]; groups: GroupSummary[]; followers: number }>("/api/rivals/following");
export const setBlock = (id: string, on: boolean) => api("/api/rivals/block", { id, on });
export const loadBlocked = () => api<{ players: Player[] }>("/api/rivals/blocked");
export const reportPlayer = (id: string, reason: string) => api("/api/rivals/report", { id, reason });
export const loadBoard = (board: string, region: string) => api<Board>(`/api/rivals/leaderboards?board=${board}&region=${region}`);

/** The 25 clan rank badges (Space Rank pack, style 1): 1 is the lowest, 25 the highest. */
export const RANK_ICONS = [
  require("../../assets/ranks/rank-01.png"), require("../../assets/ranks/rank-02.png"), require("../../assets/ranks/rank-03.png"),
  require("../../assets/ranks/rank-04.png"), require("../../assets/ranks/rank-05.png"), require("../../assets/ranks/rank-06.png"),
  require("../../assets/ranks/rank-07.png"), require("../../assets/ranks/rank-08.png"), require("../../assets/ranks/rank-09.png"),
  require("../../assets/ranks/rank-10.png"), require("../../assets/ranks/rank-11.png"), require("../../assets/ranks/rank-12.png"),
  require("../../assets/ranks/rank-13.png"), require("../../assets/ranks/rank-14.png"), require("../../assets/ranks/rank-15.png"),
  require("../../assets/ranks/rank-16.png"), require("../../assets/ranks/rank-17.png"), require("../../assets/ranks/rank-18.png"),
  require("../../assets/ranks/rank-19.png"), require("../../assets/ranks/rank-20.png"), require("../../assets/ranks/rank-21.png"),
  require("../../assets/ranks/rank-22.png"), require("../../assets/ranks/rank-23.png"), require("../../assets/ranks/rank-24.png"),
  require("../../assets/ranks/rank-25.png"),
];
export const rankIcon = (n: number) => RANK_ICONS[Math.max(1, Math.min(25, Math.round(n))) - 1];

export const CLAN_ART = {
  gold: require("../../assets/clans/chest-gold.png"),
  silver: require("../../assets/clans/chest-silver.png"),
  wood: require("../../assets/clans/chest-wood.png"),
  glow: require("../../assets/clans/glow.png"),
  frame: { clan: require("../../assets/clans/hex-yellow-border.png"), team: require("../../assets/clans/hex-blue-border.png") },
  frameBg: { clan: require("../../assets/clans/hex-yellow-bg.png"), team: require("../../assets/clans/hex-blue-bg.png") },
};
