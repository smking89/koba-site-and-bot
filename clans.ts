/**
 * Clans and teams in KOBA Rivals. Both work the same way; a player can be in one clan and one team at once.
 *
 * - The leader creates the group: name, tag (2-5 letters/numbers), region, size cap (clans up to 50, teams up to 6), picture.
 * - Joining: a 4-digit code joins straight away (if there's room); without a code a player sends a join request
 *   that the leader or a rank allowed to accept requests approves; ranks allowed to invite can invite by username.
 * - Ranks: each group has named ranks, each with one of the 25 rank badges (style 1 of the Space Rank pack), a
 *   level, and a set of permissions (PERMS) the leader turns on or off per rank. The leader always has all of them.
 *   Members can only act on members below their own rank.
 * - Teams can join a clan: the team captain uses the clan's code (joins straight away) or sends a request that a
 *   clan rank with the "teams" permission accepts. A team is in one clan at most; a clan holds up to 10 teams.
 * - Following: players follow players, clans and teams. Blocking a player hides them both ways and stops follows.
 * - Leaderboards: players by KOBA Score; clans and teams by their members' combined KOBA Score. Global or by region.
 */

import { randomInt } from "node:crypto";
import { kobaStats } from "./playfab.ts";
import { publicCard, REGION_LABEL, rivalsTables } from "./rivals.ts";

export const GROUP_CAP: Record<"clan" | "team", number> = { clan: 50, team: 6 };
export const GROUP_CAP_MAX = GROUP_CAP.clan;
export const CLAN_TEAMS_MAX = 10;
/** What a rank can be allowed to do. "teams" only matters for clans. */
export const PERMS = ["invite", "requests", "remove", "promote", "code", "edit", "teams"] as const;
export type Perm = (typeof PERMS)[number];
export const RANK_ICONS = 25;
const MAX_RANKS = 10;
export const REGIONS = ["na", "eu", "oce", "asia-sa"] as const;

export type GroupKind = "clan" | "team";
export type GroupRank = { id: string; name: string; icon: number; level: number; perms: Perm[]; manage?: boolean };
export type GroupMember = { accountId: string; rankId: string; joinedAt: number };
export type Group = {
  id: string;
  kind: GroupKind;
  name: string;
  tag: string;
  about: string;
  region: string;
  cap: number;
  avatar?: string;
  code: string;
  leaderId: string;
  createdAt: number;
  ranks: GroupRank[];
  members: GroupMember[];
  requests: { accountId: string; at: number }[];
  invites: { accountId: string; by: string; at: number }[];
  /** Teams only: the clan this team is in. */
  clanId?: string;
  /** Clans only: teams asking to join. */
  teamRequests?: { teamId: string; at: number }[];
};
export type Follow = { from: string; kind: "player" | "clan" | "team"; to: string; at: number };

type Store = any;
type AccountLike = { id: string; status?: string; username?: string; rivals?: any; rivalsSeenAt?: number; [key: string]: unknown };
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

export function groupTables(store: Store) {
  rivalsTables(store);
  store.groups ??= [];
  store.follows ??= [];
  // Older ranks had one "can manage" switch: it becomes every permission (or none). Teams over the new cap of 6 keep
  // their members but can't grow.
  for (const g of store.groups as Group[]) {
    for (const r of g.ranks) if (!Array.isArray(r.perms)) { r.perms = r.manage ? [...PERMS] : []; delete r.manage; }
    if (g.cap > GROUP_CAP[g.kind]) g.cap = Math.max(GROUP_CAP[g.kind], g.members.length);
  }
  return store as { groups: Group[]; follows: Follow[]; rivalsBlocks: { from: string; to: string; at: number }[]; accounts: AccountLike[] };
}

const KIND_WORD: Record<GroupKind, string> = { clan: "clan", team: "team" };
const blockedEither = (store: Store, a: string, b: string) => (store.rivalsBlocks ?? []).some((x: any) => (x.from === a && x.to === b) || (x.from === b && x.to === a));
const accountOf = (store: Store, id: string) => (store.accounts as AccountLike[]).find((a) => a.id === id && !a.status && a.rivals);
export const groupOf = (store: Store, kind: GroupKind, accountId: string) => groupTables(store).groups.find((g) => g.kind === kind && g.members.some((m) => m.accountId === accountId));
const memberOf = (group: Group, accountId: string) => group.members.find((m) => m.accountId === accountId);
const rankOf = (group: Group, rankId: string) => group.ranks.find((r) => r.id === rankId);
const levelOf = (group: Group, accountId: string) => {
  const member = memberOf(group, accountId);
  return member ? rankOf(group, member.rankId)?.level ?? 0 : -1;
};
const leaderRank = (group: Group) => [...group.ranks].sort((a, b) => b.level - a.level)[0];
const lowestRank = (group: Group) => [...group.ranks].sort((a, b) => a.level - b.level)[0];
/** The leader can do everything; anyone else needs the permission on their rank. */
export const can = (group: Group, accountId: string, perm: Perm) =>
  group.leaderId === accountId || Boolean(rankOf(group, memberOf(group, accountId)?.rankId ?? "")?.perms?.includes(perm));
export const permsOf = (group: Group, accountId: string): Perm[] =>
  !memberOf(group, accountId) ? [] : group.leaderId === accountId ? [...PERMS] : [...(rankOf(group, memberOf(group, accountId)!.rankId)?.perms ?? [])];
const NO_PERM: Record<Perm, string> = {
  invite: "Your rank can't invite players.",
  requests: "Your rank can't answer join requests.",
  remove: "Your rank can't remove members.",
  promote: "Your rank can't promote or demote.",
  code: "Your rank can't make a new code.",
  edit: "Your rank can't edit this.",
  teams: "Your rank can't manage teams.",
};

function defaultRanks(kind: GroupKind, newId: () => string): GroupRank[] {
  return kind === "clan"
    ? [
        { id: newId(), name: "Leader", icon: 25, level: 100, perms: [...PERMS] },
        { id: newId(), name: "Officer", icon: 17, level: 70, perms: ["invite", "requests", "remove", "promote", "teams"] },
        { id: newId(), name: "Member", icon: 9, level: 40, perms: ["invite"] },
        { id: newId(), name: "Recruit", icon: 1, level: 10, perms: [] },
      ]
    : [
        { id: newId(), name: "Captain", icon: 24, level: 100, perms: [...PERMS] },
        { id: newId(), name: "Member", icon: 9, level: 40, perms: ["invite"] },
      ];
}

function freshCode(store: Store) {
  const used = new Set(groupTables(store).groups.map((g) => g.code));
  for (let i = 0; i < 200; i += 1) {
    const code = String(randomInt(0, 10_000)).padStart(4, "0");
    if (!used.has(code)) return code;
  }
  return String(randomInt(0, 10_000)).padStart(4, "0");
}

function cleanName(raw: unknown) {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 24) return fail("Use 3 to 24 characters for the name.");
  return { ok: true as const, name };
}
function cleanTag(raw: unknown) {
  const tag = String(raw ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,5}$/.test(tag)) return fail("The tag is 2 to 5 letters or numbers.");
  return { ok: true as const, tag };
}
const cleanRegion = (raw: unknown) => ((REGIONS as readonly string[]).includes(String(raw)) ? String(raw) : "na");
const cleanCap = (kind: GroupKind, raw: unknown, members = 1) => Math.max(Math.max(2, members), Math.min(GROUP_CAP[kind], Math.round(Number(raw) || GROUP_CAP[kind])));
const taken = (store: Store, kind: GroupKind, field: "name" | "tag", value: string, except?: string) =>
  groupTables(store).groups.some((g) => g.kind === kind && g.id !== except && g[field].toLowerCase() === value.toLowerCase());

/** Joins (internal): drops any pending request/invite and puts them in at the lowest rank. */
function addMember(group: Group, accountId: string, now: number) {
  group.requests = group.requests.filter((r) => r.accountId !== accountId);
  group.invites = group.invites.filter((i) => i.accountId !== accountId);
  group.members.push({ accountId, rankId: lowestRank(group).id, joinedAt: now });
}
function canJoin(store: Store, group: Group, accountId: string): string | null {
  if (memberOf(group, accountId)) return `You're already in this ${KIND_WORD[group.kind]}.`;
  if (groupOf(store, group.kind, accountId)) return `You're already in a ${KIND_WORD[group.kind]}. Leave it first.`;
  if (group.members.length >= group.cap) return `This ${KIND_WORD[group.kind]} is full.`;
  if (group.members.some((m) => blockedEither(store, m.accountId, accountId))) return `You can't join this ${KIND_WORD[group.kind]}.`;
  return null;
}

export function createGroup(store: Store, me: AccountLike, body: Record<string, unknown>, now: number, newId: () => string): Result<{ group: Group }> {
  const kind: GroupKind = body.kind === "team" ? "team" : "clan";
  if (groupOf(store, kind, me.id)) return fail(`You're already in a ${KIND_WORD[kind]}. Leave it first.`);
  const name = cleanName(body.name);
  if (!name.ok) return name;
  const tag = cleanTag(body.tag);
  if (!tag.ok) return tag;
  if (taken(store, kind, "name", name.name)) return fail(`A ${KIND_WORD[kind]} already has that name.`);
  if (taken(store, kind, "tag", tag.tag)) return fail(`A ${KIND_WORD[kind]} already has that tag.`);
  const ranks = defaultRanks(kind, newId);
  const group: Group = {
    id: newId(), kind, name: name.name, tag: tag.tag, about: String(body.about ?? "").trim().slice(0, 200), region: cleanRegion(body.region),
    cap: cleanCap(kind, body.cap), code: freshCode(store), leaderId: me.id, createdAt: now, ranks,
    members: [{ accountId: me.id, rankId: ranks[0].id, joinedAt: now }], requests: [], invites: [],
  };
  groupTables(store).groups.push(group);
  return { ok: true, group };
}

export function updateGroup(store: Store, me: AccountLike, group: Group, body: Record<string, unknown>, saveImage?: (dataUrl: string) => string): Result {
  if (!can(group, me.id, "edit")) return fail(NO_PERM.edit);
  if (body.name !== undefined) {
    const name = cleanName(body.name);
    if (!name.ok) return name;
    if (taken(store, group.kind, "name", name.name, group.id)) return fail(`A ${KIND_WORD[group.kind]} already has that name.`);
    group.name = name.name;
  }
  if (body.tag !== undefined) {
    const tag = cleanTag(body.tag);
    if (!tag.ok) return tag;
    if (taken(store, group.kind, "tag", tag.tag, group.id)) return fail(`A ${KIND_WORD[group.kind]} already has that tag.`);
    group.tag = tag.tag;
  }
  if (body.about !== undefined) group.about = String(body.about ?? "").trim().slice(0, 200);
  if (body.region !== undefined) group.region = cleanRegion(body.region);
  if (body.cap !== undefined) {
    if (Math.round(Number(body.cap)) < group.members.length) return fail(`There are ${group.members.length} members, so the size can't be lower than that.`);
    group.cap = cleanCap(group.kind, body.cap, group.members.length);
  }
  if (body.avatar !== undefined && saveImage) {
    try {
      group.avatar = body.avatar ? saveImage(String(body.avatar)) : undefined;
    } catch (err) {
      return fail(err instanceof Error ? err.message : "That picture didn't save.");
    }
  }
  return { ok: true };
}

export function newCode(store: Store, me: AccountLike, group: Group): Result<{ code: string }> {
  if (!can(group, me.id, "code")) return fail(NO_PERM.code);
  group.code = freshCode(store);
  return { ok: true, code: group.code };
}

/** Tries a 4-digit code. Callers limit how often a player can try (4 digits are guessable). */
export function joinWithCode(store: Store, me: AccountLike, kind: GroupKind | undefined, code: unknown, now: number): Result<{ group: Group }> {
  const clean = String(code ?? "").trim();
  if (!/^\d{4}$/.test(clean)) return fail("Codes are 4 digits.");
  const group = groupTables(store).groups.find((g) => g.code === clean && (!kind || g.kind === kind));
  if (!group) return fail("No clan or team has that code.");
  const why = canJoin(store, group, me.id);
  if (why) return fail(why);
  addMember(group, me.id, now);
  return { ok: true, group };
}

export function requestToJoin(store: Store, me: AccountLike, group: Group, now: number): Result {
  const why = canJoin(store, group, me.id);
  if (why) return fail(why);
  if (group.requests.some((r) => r.accountId === me.id)) return fail("Your request is already waiting.");
  // An invite already waiting for them: asking is the same as saying yes.
  if (group.invites.some((i) => i.accountId === me.id)) {
    addMember(group, me.id, now);
    return { ok: true };
  }
  group.requests.push({ accountId: me.id, at: now });
  return { ok: true };
}

export function answerRequest(store: Store, me: AccountLike, group: Group, accountId: string, accept: boolean, now: number): Result {
  if (!can(group, me.id, "requests")) return fail(NO_PERM.requests);
  if (!group.requests.some((r) => r.accountId === accountId)) return fail("That request is gone.");
  group.requests = group.requests.filter((r) => r.accountId !== accountId);
  if (!accept) return { ok: true };
  if (!accountOf(store, accountId)) return fail("That player isn't available.");
  const why = canJoin(store, group, accountId);
  if (why) return fail(why.replace("You're", "They're").replace("You can't", "They can't"));
  addMember(group, accountId, now);
  return { ok: true };
}

export function invitePlayer(store: Store, me: AccountLike, group: Group, target: AccountLike | undefined, now: number): Result {
  if (!can(group, me.id, "invite")) return fail(NO_PERM.invite);
  if (!target || !target.rivals || target.status) return fail("No player with that username.");
  if (target.id === me.id) return fail("You're already in.");
  if (blockedEither(store, me.id, target.id)) return fail("You can't invite that player.");
  if ((target.rivals as any)?.groupInvites === "nobody") return fail("That player doesn't take invites.");
  if (memberOf(group, target.id)) return fail("They're already in.");
  if (group.members.length >= group.cap) return fail(`Your ${KIND_WORD[group.kind]} is full.`);
  if (group.invites.some((i) => i.accountId === target.id)) return fail("They already have an invite.");
  // They already asked to join: inviting them is the same as saying yes.
  if (group.requests.some((r) => r.accountId === target.id)) return answerRequest(store, me, group, target.id, true, now);
  group.invites.push({ accountId: target.id, by: me.id, at: now });
  return { ok: true };
}

export function answerInvite(store: Store, me: AccountLike, group: Group, accept: boolean, now: number): Result {
  if (!group.invites.some((i) => i.accountId === me.id)) return fail("That invite is gone.");
  if (!accept) {
    group.invites = group.invites.filter((i) => i.accountId !== me.id);
    return { ok: true };
  }
  const why = canJoin(store, group, me.id);
  if (why) return fail(why);
  addMember(group, me.id, now);
  return { ok: true };
}

/** Promote/demote one step, set a rank, or remove a member. Only on members below your own rank. */
export function manageMember(group: Group, me: AccountLike, accountId: string, action: "promote" | "demote" | "rank" | "remove", rankId?: string): Result {
  const target = memberOf(group, accountId);
  if (!target) return fail("They aren't in this group.");
  if (accountId === me.id) return fail("You can't do that to yourself.");
  const mine = group.leaderId === me.id ? Infinity : levelOf(group, me.id);
  if (!can(group, me.id, action === "remove" ? "remove" : "promote")) return fail(NO_PERM[action === "remove" ? "remove" : "promote"]);
  if (levelOf(group, accountId) >= mine || accountId === group.leaderId) return fail("You can only manage members below your rank.");
  if (action === "remove") {
    group.members = group.members.filter((m) => m.accountId !== accountId);
    return { ok: true };
  }
  const ordered = [...group.ranks].filter((r) => r.id !== leaderRank(group).id).sort((a, b) => a.level - b.level);
  const at = ordered.findIndex((r) => r.id === target.rankId);
  const next = action === "rank" ? ordered.find((r) => r.id === rankId) : ordered[at + (action === "promote" ? 1 : -1)];
  if (!next) return fail(action === "promote" ? "They're already at the top rank you can give." : action === "demote" ? "They're already at the lowest rank." : "Pick a rank.");
  if (next.level >= mine) return fail("You can only give ranks below your own.");
  target.rankId = next.id;
  return { ok: true };
}

/** The leader edits the ranks: names, badges (1-25), permissions. Order sets the level, top first. */
export function setRanks(group: Group, me: AccountLike, raw: unknown, newId: () => string): Result {
  if (group.leaderId !== me.id) return fail("Only the leader can edit ranks.");
  const list = Array.isArray(raw) ? raw.slice(0, MAX_RANKS) : [];
  if (list.length < 2) return fail("Keep at least two ranks.");
  const ranks: GroupRank[] = [];
  for (const [i, r] of list.entries()) {
    const name = String((r as any)?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 20);
    if (!name) return fail("Every rank needs a name.");
    const icon = Math.round(Number((r as any)?.icon));
    if (!(icon >= 1 && icon <= RANK_ICONS)) return fail(`Pick a badge from 1 to ${RANK_ICONS}.`);
    const existing = group.ranks.find((x) => x.id === (r as any)?.id);
    const asked = Array.isArray((r as any)?.perms) ? (r as any).perms.map(String) : (r as any)?.manage ? [...PERMS] : [];
    const perms = i === 0 ? [...PERMS] : PERMS.filter((p) => asked.includes(p));
    ranks.push({ id: existing?.id ?? newId(), name, icon, level: (list.length - i) * 10, perms });
  }
  // Members on a deleted rank drop to the lowest one; the leader stays on the top rank.
  const lowest = ranks[ranks.length - 1];
  for (const m of group.members) {
    if (m.accountId === group.leaderId) m.rankId = ranks[0].id;
    else if (!ranks.some((r) => r.id === m.rankId) || m.rankId === ranks[0].id) m.rankId = lowest.id;
  }
  group.ranks = ranks;
  return { ok: true };
}

export function leaveGroup(store: Store, me: AccountLike, group: Group): Result {
  if (!memberOf(group, me.id)) return fail("You're not in this group.");
  if (group.leaderId === me.id) {
    if (group.members.length > 1) return fail("Pass leadership to someone else first, or close the group.");
    return closeGroup(store, me, group);
  }
  group.members = group.members.filter((m) => m.accountId !== me.id);
  return { ok: true };
}

export function transferLeader(group: Group, me: AccountLike, accountId: string): Result {
  if (group.leaderId !== me.id) return fail("Only the leader can pass leadership.");
  const target = memberOf(group, accountId);
  if (!target || accountId === me.id) return fail("Pick a member.");
  const top = leaderRank(group);
  const second = [...group.ranks].sort((a, b) => b.level - a.level)[1] ?? lowestRank(group);
  memberOf(group, me.id)!.rankId = second.id;
  target.rankId = top.id;
  group.leaderId = accountId;
  return { ok: true };
}

export function closeGroup(store: Store, me: AccountLike, group: Group): Result {
  if (group.leaderId !== me.id) return fail("Only the leader can close it.");
  removeGroup(store, group);
  return { ok: true };
}

/** Takes a group out for good: its follows go, a closed clan lets its teams go, a closed team leaves its clan. */
function removeGroup(store: Store, group: Group) {
  const t = groupTables(store);
  t.groups.splice(t.groups.indexOf(group), 1);
  t.follows.splice(0, t.follows.length, ...t.follows.filter((f) => !(f.kind === group.kind && f.to === group.id)));
  for (const g of t.groups) {
    if (group.kind === "clan" && g.clanId === group.id) delete g.clanId;
    if (group.kind === "team" && g.teamRequests) g.teamRequests = g.teamRequests.filter((r) => r.teamId !== group.id);
  }
}

// ── teams in clans ──────────────────────────────────────────────────────────

const teamsIn = (store: Store, clan: Group) => groupTables(store).groups.filter((g) => g.kind === "team" && g.clanId === clan.id);
function teamCanJoin(store: Store, team: Group, clan: Group): string | null {
  if (team.clanId === clan.id) return "Your team is already in this clan.";
  if (team.clanId) return "Your team is already in a clan. Leave it first.";
  if (teamsIn(store, clan).length >= CLAN_TEAMS_MAX) return `This clan already has ${CLAN_TEAMS_MAX} teams.`;
  if (team.members.some((m) => clan.members.some((c) => blockedEither(store, m.accountId, c.accountId)))) return "Your team can't join this clan.";
  return null;
}

/** The team captain puts the team in a clan: with the clan's code it joins straight away, otherwise it asks. */
export function teamJoinClan(store: Store, me: AccountLike, team: Group, body: Record<string, unknown>, now: number): Result<{ joined: boolean }> {
  if (team.kind !== "team") return fail("Only teams can join a clan.");
  if (team.leaderId !== me.id) return fail("Only the team captain can do that.");
  const t = groupTables(store);
  const code = String(body.code ?? "").trim();
  let clan: Group | undefined;
  if (code) {
    if (!/^\d{4}$/.test(code)) return fail("Codes are 4 digits.");
    clan = t.groups.find((g) => g.kind === "clan" && g.code === code);
    if (!clan) return fail("No clan has that code.");
  } else {
    clan = t.groups.find((g) => g.kind === "clan" && g.id === String(body.clanId ?? ""));
    if (!clan) return fail("That clan is gone.");
  }
  const why = teamCanJoin(store, team, clan);
  if (why) return fail(why);
  clan.teamRequests ??= [];
  if (code) {
    clan.teamRequests = clan.teamRequests.filter((r) => r.teamId !== team.id);
    team.clanId = clan.id;
    return { ok: true, joined: true };
  }
  if (clan.teamRequests.some((r) => r.teamId === team.id)) return fail("Your request is already waiting.");
  clan.teamRequests.push({ teamId: team.id, at: now });
  return { ok: true, joined: false };
}

export function teamLeaveClan(store: Store, me: AccountLike, team: Group): Result {
  if (team.kind !== "team" || team.leaderId !== me.id) return fail("Only the team captain can do that.");
  if (!team.clanId) return fail("Your team isn't in a clan.");
  delete team.clanId;
  return { ok: true };
}

/** A clan rank with "teams" accepts or turns down a team's request. */
export function answerTeamRequest(store: Store, me: AccountLike, clan: Group, teamId: string, accept: boolean): Result {
  if (clan.kind !== "clan") return fail("Only clans take teams.");
  if (!can(clan, me.id, "teams")) return fail(NO_PERM.teams);
  if (!(clan.teamRequests ?? []).some((r) => r.teamId === teamId)) return fail("That request is gone.");
  clan.teamRequests = (clan.teamRequests ?? []).filter((r) => r.teamId !== teamId);
  if (!accept) return { ok: true };
  const team = groupTables(store).groups.find((g) => g.kind === "team" && g.id === teamId);
  if (!team) return fail("That team is gone.");
  const why = teamCanJoin(store, team, clan);
  if (why) return fail(why.replace("Your team", "That team"));
  team.clanId = clan.id;
  return { ok: true };
}

export function removeTeam(store: Store, me: AccountLike, clan: Group, teamId: string): Result {
  if (clan.kind !== "clan") return fail("Only clans have teams.");
  if (!can(clan, me.id, "teams")) return fail(NO_PERM.teams);
  const team = teamsIn(store, clan).find((g) => g.id === teamId);
  if (!team) return fail("That team isn't in this clan.");
  delete team.clanId;
  return { ok: true };
}

// ── following and blocking ──────────────────────────────────────────────────

export function follow(store: Store, me: AccountLike, kind: unknown, to: unknown, on: boolean, now: number): Result {
  const t = groupTables(store);
  const k = kind === "clan" || kind === "team" ? kind : "player";
  const id = String(to ?? "");
  if (k === "player") {
    if (id === me.id) return fail("You can't follow yourself.");
    const target = accountOf(store, id);
    if (!target) return fail("That player isn't available.");
    if (blockedEither(store, me.id, id)) return fail("You can't follow that player.");
    if ((target.rivals as any)?.allowFollows === false && on) return fail("That player doesn't take followers.");
  } else if (!t.groups.some((g) => g.kind === k && g.id === id)) return fail(`That ${k} is gone.`);
  t.follows.splice(0, t.follows.length, ...t.follows.filter((f) => !(f.from === me.id && f.kind === k && f.to === id)));
  if (on) t.follows.push({ from: me.id, kind: k, to: id, at: now });
  return { ok: true };
}

/** Blocking hides both players from each other, ends follows both ways and closes matches (as reporting does). */
export function blockPlayer(store: Store, me: AccountLike, id: string, on: boolean, now: number): Result {
  const t = groupTables(store);
  if (id === me.id) return fail("You can't block yourself.");
  if (on) {
    if (!(store.accounts as AccountLike[]).some((a) => a.id === id)) return fail("That player isn't available.");
    if (!t.rivalsBlocks.some((b) => b.from === me.id && b.to === id)) t.rivalsBlocks.push({ from: me.id, to: id, at: now });
    t.follows.splice(0, t.follows.length, ...t.follows.filter((f) => !(f.kind === "player" && ((f.from === me.id && f.to === id) || (f.from === id && f.to === me.id)))));
    for (const m of store.rivalsMatches ?? []) if (!m.closedAt && ((m.a === me.id && m.b === id) || (m.b === me.id && m.a === id))) m.closedAt = now;
  } else {
    store.rivalsBlocks = t.rivalsBlocks.filter((b) => !(b.from === me.id && b.to === id));
  }
  return { ok: true };
}

export function blockedList(store: Store, me: AccountLike, avatarOf: (id: string) => string | undefined, now: number) {
  return (store.rivalsBlocks ?? [])
    .filter((b: any) => b.from === me.id)
    .map((b: any) => (store.accounts as AccountLike[]).find((a) => a.id === b.to))
    .filter((a: AccountLike | undefined): a is AccountLike => Boolean(a?.rivals))
    .map((a: AccountLike) => publicCard(a as any, avatarOf(a.id), now));
}

// ── what the app sees ───────────────────────────────────────────────────────

const scoreOf = (a: AccountLike) => Number((kobaStats(a as any) as any).score ?? 0) || 0;

export function groupView(store: Store, group: Group, me: AccountLike, avatarOf: (id: string) => string | undefined, now: number) {
  const t = groupTables(store);
  const people = group.members
    .map((m) => ({ m, a: accountOf(store, m.accountId) }))
    .filter((x): x is { m: GroupMember; a: AccountLike } => Boolean(x.a))
    .filter(({ a }) => a.id === me.id || !blockedEither(store, me.id, a.id));
  const perms = permsOf(group, me.id);
  const manage = perms.includes("requests") || perms.includes("invite");
  const isMember = Boolean(memberOf(group, me.id));
  const ranks = [...group.ranks].sort((a, b) => b.level - a.level);
  return {
    id: group.id,
    kind: group.kind,
    name: group.name,
    tag: group.tag,
    about: group.about,
    region: REGION_LABEL[group.region] ?? group.region,
    regionKey: group.region,
    cap: group.cap,
    avatar: group.avatar,
    score: people.reduce((sum, { a }) => sum + scoreOf(a), 0),
    size: group.members.length,
    followers: t.follows.filter((f) => f.kind === group.kind && f.to === group.id).length,
    following: t.follows.some((f) => f.from === me.id && f.kind === group.kind && f.to === group.id),
    ranks,
    members: people
      .map(({ m, a }) => ({ ...publicCard(a as any, avatarOf(a.id), now), rankId: m.rankId, leader: a.id === group.leaderId, you: a.id === me.id, joinedAt: m.joinedAt }))
      .sort((x, y) => (rankOf(group, y.rankId)?.level ?? 0) - (rankOf(group, x.rankId)?.level ?? 0) || x.joinedAt - y.joinedAt),
    me: isMember ? { rankId: memberOf(group, me.id)!.rankId, leader: group.leaderId === me.id, manage, perms } : null,
    // Only members see the code; only managers see waiting requests and sent invites.
    code: isMember ? group.code : undefined,
    requested: group.requests.some((r) => r.accountId === me.id),
    invited: group.invites.some((i) => i.accountId === me.id),
    requests: perms.includes("requests")
      ? group.requests.map((r) => accountOf(store, r.accountId)).filter((a): a is AccountLike => Boolean(a)).map((a) => publicCard(a as any, avatarOf(a.id), now))
      : undefined,
    invites: perms.includes("invite") ? group.invites.length : undefined,
    // A clan lists its teams; a team shows its clan (and the clan it asked to join).
    teams: group.kind === "clan" ? teamsIn(store, group).map((g) => groupSummary(store, g, me)) : undefined,
    teamRequests: group.kind === "clan" && perms.includes("teams")
      ? (group.teamRequests ?? []).map((r) => t.groups.find((g) => g.id === r.teamId)).filter((g): g is Group => Boolean(g)).map((g) => groupSummary(store, g, me))
      : undefined,
    clan: group.kind === "team" && group.clanId ? summaryById(store, group.clanId, me) : undefined,
    clanRequested: group.kind === "team" && !group.clanId
      ? (() => { const c = t.groups.find((g) => g.kind === "clan" && (g.teamRequests ?? []).some((r) => r.teamId === group.id)); return c ? groupSummary(store, c, me) : undefined; })()
      : undefined,
  };
}

/** A short line for lists: name, tag, region, size, score. */
export function groupSummary(store: Store, group: Group, me: AccountLike) {
  const t = groupTables(store);
  return {
    id: group.id, kind: group.kind, name: group.name, tag: group.tag, avatar: group.avatar,
    region: REGION_LABEL[group.region] ?? group.region, size: group.members.length, cap: group.cap,
    score: group.members.reduce((sum, m) => sum + (accountOf(store, m.accountId) ? scoreOf(accountOf(store, m.accountId)!) : 0), 0),
    following: t.follows.some((f) => f.from === me.id && f.kind === group.kind && f.to === group.id),
    requested: group.requests.some((r) => r.accountId === me.id),
  };
}

const summaryById = (store: Store, id: string, me: AccountLike) => {
  const g = groupTables(store).groups.find((x) => x.id === id);
  return g ? groupSummary(store, g, me) : undefined;
};

/** My clan, my team, invites waiting for me, and who/what I follow. */
export function myGroups(store: Store, me: AccountLike, avatarOf: (id: string) => string | undefined, now: number) {
  const t = groupTables(store);
  const clan = groupOf(store, "clan", me.id);
  const team = groupOf(store, "team", me.id);
  return {
    clan: clan ? groupView(store, clan, me, avatarOf, now) : null,
    team: team ? groupView(store, team, me, avatarOf, now) : null,
    invites: t.groups.filter((g) => g.invites.some((i) => i.accountId === me.id)).map((g) => groupSummary(store, g, me)),
  };
}

export function followingView(store: Store, me: AccountLike, avatarOf: (id: string) => string | undefined, now: number) {
  const t = groupTables(store);
  const mine = t.follows.filter((f) => f.from === me.id);
  return {
    players: mine.filter((f) => f.kind === "player").map((f) => accountOf(store, f.to)).filter((a): a is AccountLike => Boolean(a) && !blockedEither(store, me.id, a!.id)).map((a) => publicCard(a as any, avatarOf(a.id), now)),
    groups: mine.filter((f) => f.kind !== "player").map((f) => t.groups.find((g) => g.kind === f.kind && g.id === f.to)).filter((g): g is Group => Boolean(g)).map((g) => groupSummary(store, g, me)),
    followers: t.follows.filter((f) => f.kind === "player" && f.to === me.id).length,
  };
}

export function searchGroups(store: Store, me: AccountLike, kind: unknown, q: unknown) {
  const k: GroupKind = kind === "team" ? "team" : "clan";
  const term = String(q ?? "").trim().toLowerCase();
  return groupTables(store).groups
    .filter((g) => g.kind === k && (!term || g.name.toLowerCase().includes(term) || g.tag.toLowerCase().includes(term)))
    .filter((g) => !g.members.some((m) => blockedEither(store, me.id, m.accountId)))
    .map((g) => groupSummary(store, g, me))
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);
}

/**
 * Leaderboards: players by KOBA Score, clans/teams by combined KOBA Score. `region` is global or one region.
 * Players who turned off "Show me on leaderboards" are left out. Top 100, plus where I (or my group) stand.
 */
export function leaderboard(store: Store, me: AccountLike, board: unknown, region: unknown, avatarOf: (id: string) => string | undefined, now: number) {
  const t = groupTables(store);
  const where = (REGIONS as readonly string[]).includes(String(region)) ? String(region) : "global";
  if (board === "clans" || board === "teams") {
    const kind: GroupKind = board === "clans" ? "clan" : "team";
    const rows = t.groups
      .filter((g) => g.kind === kind && (where === "global" || g.region === where))
      .map((g) => groupSummary(store, g, me))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    const mine = groupOf(store, kind, me.id);
    const at = mine ? rows.findIndex((r) => r.id === mine.id) : -1;
    return { board, region: where, rows: rows.slice(0, 100).map((r, i) => ({ place: i + 1, ...r })), me: at >= 0 ? { place: at + 1, ...rows[at] } : null };
  }
  const rows = (t.accounts as AccountLike[])
    .filter((a) => a.rivals && !a.status && a.rivals.leaderboard !== false && (where === "global" || a.rivals.region === where))
    .filter((a) => a.id === me.id || !blockedEither(store, me.id, a.id))
    .map((a) => ({ a, score: scoreOf(a) }))
    .sort((x, y) => y.score - x.score || String(x.a.username ?? "").localeCompare(String(y.a.username ?? "")));
  const card = (a: AccountLike) => {
    const clan = groupOf(store, "clan", a.id);
    return { ...publicCard(a as any, avatarOf(a.id), now), clanTag: clan?.tag };
  };
  const at = rows.findIndex((r) => r.a.id === me.id);
  return {
    board: "players",
    region: where,
    rows: rows.slice(0, 100).map((r, i) => ({ place: i + 1, ...card(r.a) })),
    me: at >= 0 ? { place: at + 1, ...card(rows[at].a) } : null,
  };
}

/** When an account is deleted: out of every group (a leader's group passes to the next-highest member, or closes). */
export function groupsForget(store: Store, accountId: string) {
  const t = groupTables(store);
  for (const group of [...t.groups]) {
    group.requests = group.requests.filter((r) => r.accountId !== accountId);
    group.invites = group.invites.filter((i) => i.accountId !== accountId && i.by !== accountId);
    if (!memberOf(group, accountId)) continue;
    group.members = group.members.filter((m) => m.accountId !== accountId);
    if (group.leaderId !== accountId) continue;
    const heir = [...group.members].sort((a, b) => (rankOf(group, b.rankId)?.level ?? 0) - (rankOf(group, a.rankId)?.level ?? 0) || a.joinedAt - b.joinedAt)[0];
    if (!heir) removeGroup(store, group);
    else {
      group.leaderId = heir.accountId;
      heir.rankId = leaderRank(group).id;
    }
  }
  t.follows.splice(0, t.follows.length, ...t.follows.filter((f) => f.from !== accountId && !(f.kind === "player" && f.to === accountId)));
}
