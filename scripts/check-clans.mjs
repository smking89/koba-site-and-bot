// Clans and teams: codes, requests, invites, ranks, caps, leaving, following, blocking and leaderboards.
import assert from "node:assert/strict";
const C = await import("../clans.ts");

let n = 0;
const newId = () => `id-${String(++n).padStart(6, "0")}`;
const player = (id, region = "na", extra = {}) => ({ id, username: id, role: "player", createdAt: 0, rivals: { gamertag: id, platform: "xbox", region, country: "US", groupSize: "Duo", bio: "", tags: [], socials: {}, discoverable: true, showOnline: true, ...extra } });
const store = { accounts: ["lead", "off", "mem", "new", "far", "rude"].map((id) => player(id, id === "far" ? "eu" : "na")) };
const me = (id) => store.accounts.find((a) => a.id === id);
const now = 1000;
const ok = (r, why) => { assert.equal(r.ok, true, `${why}: ${r.error}`); return r; };
const no = (r, match, why) => { assert.equal(r.ok, false, why); if (match) assert.match(r.error, match, why); };

// Create.
no(C.createGroup(store, me("lead"), { kind: "clan", name: "ab", tag: "RUST" }, now, newId), /3 to 24/, "short names refused");
no(C.createGroup(store, me("lead"), { kind: "clan", name: "Raid Bosses", tag: "R!" }, now, newId), /2 to 5/, "bad tags refused");
const clan = ok(C.createGroup(store, me("lead"), { kind: "clan", name: "Raid Bosses", tag: "rb", region: "na", cap: 3 }, now, newId), "create").group;
assert.equal(clan.tag, "RB");
assert.match(clan.code, /^\d{4}$/);
assert.equal(clan.cap, 3);
assert.equal(clan.ranks.length, 4, "clans start with Leader, Officer, Member, Recruit");
no(C.createGroup(store, me("lead"), { kind: "clan", name: "Second", tag: "SC" }, now, newId), /already in a clan/, "one clan per player");
no(C.createGroup(store, me("off"), { kind: "clan", name: "raid bosses", tag: "XX" }, now, newId), /that name/, "names are unique");
const team = ok(C.createGroup(store, me("lead"), { kind: "team", name: "Duo Kings", tag: "DK" }, now, newId), "a clan member can also have a team").group;
assert.equal(team.ranks.length, 2);
assert.equal(C.createGroup(store, me("lead"), { kind: "team", name: "x", tag: "DK", cap: 999 }, now, newId).ok, false);
assert.equal(team.cap, 6, "teams hold 6 at most");
C.updateGroup(store, me("lead"), team, { cap: 40 });
assert.equal(team.cap, 6, "a team's cap can't go over 6");

// Join with the code; full groups refuse.
no(C.joinWithCode(store, me("off"), "clan", "12a4", now), /4 digits/, "codes are 4 digits");
ok(C.joinWithCode(store, me("off"), "clan", clan.code, now), "code joins straight away");
no(C.joinWithCode(store, me("off"), "clan", clan.code, now), /already in this/, "can't join twice");
// Request + approve.
ok(C.requestToJoin(store, me("mem"), clan, now), "request");
no(C.requestToJoin(store, me("mem"), clan, now), /already waiting/, "one request at a time");
no(C.answerRequest(store, me("off"), clan, "mem", true, now), /can't answer join requests/, "recruits can't approve");
ok(C.manageMember(clan, me("lead"), "off", "rank", clan.ranks.find((r) => r.name === "Officer").id), "leader makes them Officer");
ok(C.answerRequest(store, me("off"), clan, "mem", true, now), "officer approves");
assert.equal(clan.members.length, 3);
// Full now (cap 3): code, request and invite all refuse.
no(C.joinWithCode(store, me("new"), "clan", clan.code, now), /full/, "full by code");
no(C.invitePlayer(store, me("lead"), clan, me("new"), now), /full/, "full by invite");
ok(C.updateGroup(store, me("lead"), clan, { cap: 50 }), "raise the cap");
no(C.updateGroup(store, me("lead"), clan, { cap: 1 }), /can't be lower/, "cap below members is refused");
assert.equal(clan.cap >= 3, true, "cap never drops below the member count");
C.updateGroup(store, me("lead"), clan, { cap: 999 });
assert.equal(clan.cap, 50, "cap is 50 at most");
// Invite by username, accept.
ok(C.invitePlayer(store, me("lead"), clan, me("new"), now), "invite");
assert.equal(C.myGroups(store, me("new"), () => undefined, now).invites.length, 1, "the invite shows in their inbox");
ok(C.answerInvite(store, me("new"), clan, true, now), "accept invite");
// Players who said "nobody" can't be invited.
me("far").rivals.groupInvites = "nobody";
no(C.invitePlayer(store, me("lead"), clan, me("far"), now), /doesn't take invites/, "invite settings respected");

// Ranks: promote/demote steps, only below your own rank.
const rankName = (id) => clan.ranks.find((r) => r.id === clan.members.find((m) => m.accountId === id).rankId).name;
assert.equal(rankName("new"), "Recruit");
ok(C.manageMember(clan, me("off"), "new", "promote"), "officer promotes a recruit");
assert.equal(rankName("new"), "Member");
no(C.manageMember(clan, me("off"), "new", "promote"), /below your own/, "officers can't make officers");
no(C.manageMember(clan, me("off"), "lead", "demote"), /below your rank/, "nobody demotes the leader");
no(C.manageMember(clan, me("mem"), "new", "remove"), /can.t remove/, "members can't remove");
ok(C.manageMember(clan, me("lead"), "new", "demote"), "leader demotes");
assert.equal(rankName("new"), "Recruit");
no(C.manageMember(clan, me("lead"), "new", "demote"), /lowest/, "can't go below the lowest rank");
// Leader renames ranks and picks badges.
no(C.setRanks(clan, me("off"), [], newId), /Only the leader/);
no(C.setRanks(clan, me("lead"), [{ name: "A", icon: 25 }, { name: "B", icon: 99 }], newId), /1 to 25/, "badges are 1-25");
const [top, officer, member] = [...clan.ranks].sort((a, b) => b.level - a.level);
ok(C.setRanks(clan, me("lead"), [{ id: top.id, name: "Warlord", icon: 25 }, { id: officer.id, name: "Captain", icon: 20, perms: ["invite", "requests", "promote", "remove", "teams", "bogus"] }, { id: member.id, name: "Raider", icon: 10, perms: [] }], newId), "rename ranks, drop Recruit");
assert.deepEqual(clan.ranks[1].perms, ["invite", "requests", "remove", "promote", "teams"], "only known permissions are kept");
assert.equal(clan.ranks[0].perms.length, C.PERMS.length, "the leader rank always has every permission");
// Permissions are per rank: a Raider can't invite; give Raiders invite and they can.
no(C.invitePlayer(store, me("new"), clan, me("rude"), now), /can't invite/, "no invite permission");
ok(C.setRanks(clan, me("lead"), clan.ranks.map((r, i) => ({ ...r, perms: i === 2 ? ["invite"] : r.perms })), newId), "leader turns on invite for Raiders");
ok(C.invitePlayer(store, me("new"), clan, me("rude"), now), "raider invites now");
no(C.manageMember(clan, me("new"), "mem", "remove"), /can't remove/, "invite doesn't mean remove");
no(C.updateGroup(store, me("off"), clan, { about: "hi" }), /can't edit/, "editing needs the edit permission");
no(C.newCode(store, me("off"), clan), /can't make a new code/, "new code needs the code permission");
const view = C.groupView(store, clan, me("off"), () => undefined, now);
assert.ok(view.me.perms.includes("requests") && !view.me.perms.includes("edit"), "the app sees my permissions");
// Old data: a rank with only "manage" gets every permission.
const legacy = { groups: [{ ...clan, id: "old", ranks: [{ id: "x", name: "Old", icon: 1, level: 10, manage: true }] }] };
C.groupTables(legacy);
assert.equal(legacy.groups[0].ranks[0].perms.length, C.PERMS.length, "old 'can manage' ranks become all permissions");
assert.equal(rankName("lead"), "Warlord");
assert.equal(rankName("new"), "Raider", "members on a removed rank move to the lowest rank");

// Teams join clans: by code straight away, or by request a "teams" rank accepts.
const squad = ok(C.createGroup(store, me("far"), { kind: "team", name: "Night Shift", tag: "NS" }, now, newId), "far makes a team").group;
no(C.teamJoinClan(store, me("lead"), squad, { code: clan.code }, now), /captain/, "only the captain moves a team");
no(C.teamJoinClan(store, me("far"), squad, { code: "0000" === clan.code ? "0001" : "0000" }, now), /No clan/, "wrong code");
ok(C.teamJoinClan(store, me("far"), squad, { clanId: clan.id }, now), "team asks to join");
no(C.teamJoinClan(store, me("far"), squad, { clanId: clan.id }, now), /already waiting/, "one request");
assert.equal(C.groupView(store, squad, me("far"), () => undefined, now).clanRequested.id, clan.id, "the team sees its request");
assert.equal(C.groupView(store, clan, me("off"), () => undefined, now).teamRequests.length, 1, "officers see team requests");
assert.equal(C.groupView(store, clan, me("new"), () => undefined, now).teamRequests, undefined, "others don't");
no(C.answerTeamRequest(store, me("new"), clan, squad.id, true), /can't manage teams/, "needs the teams permission");
ok(C.answerTeamRequest(store, me("off"), clan, squad.id, true), "officer accepts the team");
assert.equal(squad.clanId, clan.id);
assert.equal(C.groupView(store, clan, me("far"), () => undefined, now).teams[0].id, squad.id, "the clan lists its teams");
assert.equal(C.groupView(store, squad, me("far"), () => undefined, now).clan.id, clan.id, "the team shows its clan");
ok(C.removeTeam(store, me("off"), clan, squad.id), "officer removes the team");
assert.equal(squad.clanId, undefined);
ok(C.teamJoinClan(store, me("far"), squad, { code: clan.code }, now), "the code joins straight away");
ok(C.teamLeaveClan(store, me("far"), squad), "captain takes the team out");
ok(C.teamJoinClan(store, me("far"), squad, { code: clan.code }, now), "back in");
ok(C.closeGroup(store, me("far"), squad), "closing the team");
assert.equal(C.groupView(store, clan, me("off"), () => undefined, now).teams.length, 0, "a closed team leaves its clan");

// Leaving and leadership.
no(C.leaveGroup(store, me("lead"), clan), /Pass leadership/, "leader can't walk out on members");
ok(C.transferLeader(clan, me("lead"), "off"), "pass leadership");
assert.equal(clan.leaderId, "off");
assert.equal(rankName("off"), "Warlord");
ok(C.leaveGroup(store, me("lead"), clan), "old leader can leave now");

// Views: only members see the code; only managers see requests.
const outsider = C.groupView(store, clan, me("far"), () => undefined, now);
assert.equal(outsider.code, undefined, "outsiders don't see the code");
assert.equal(outsider.requests, undefined);
assert.equal(C.groupView(store, clan, me("off"), () => undefined, now).code, clan.code);

// Following and blocking.
ok(C.follow(store, me("far"), "clan", clan.id, true, now), "follow a clan");
ok(C.follow(store, me("far"), "player", "mem", true, now), "follow a player");
assert.equal(C.followingView(store, me("far"), () => undefined, now).players.length, 1);
assert.equal(C.groupView(store, clan, me("far"), () => undefined, now).followers, 1);
me("rude").rivals.allowFollows = false;
no(C.follow(store, me("far"), "player", "rude", true, now), /doesn't take followers/, "follow setting respected");
ok(C.blockPlayer(store, me("mem"), "far", true, now), "block");
assert.equal(C.followingView(store, me("far"), () => undefined, now).players.length, 0, "blocking ends follows both ways");
no(C.follow(store, me("far"), "player", "mem", true, now), /can't follow/, "blocked players can't follow");
no(C.joinWithCode(store, me("far"), "clan", clan.code, now), /can't join/, "can't join a clan with someone who blocked you");
assert.equal(C.blockedList(store, me("mem"), () => undefined, now).length, 1);
ok(C.blockPlayer(store, me("mem"), "far", false, now), "unblock");

// Leaderboards: global vs region, combined clan score, opt-out.
store.accounts.find((a) => a.id === "far").kobaScore = 0;
const players = C.leaderboard(store, me("mem"), "players", "global", () => undefined, now);
assert.ok(players.rows.length >= 5 && players.rows[0].place === 1);
assert.ok(C.leaderboard(store, me("mem"), "players", "eu", () => undefined, now).rows.every((r) => r.region === "EU"), "regional board");
me("rude").rivals.leaderboard = false;
assert.ok(!C.leaderboard(store, me("mem"), "players", "global", () => undefined, now).rows.some((r) => r.id === "rude"), "opted-out players are hidden");
const clans = C.leaderboard(store, me("mem"), "clans", "global", () => undefined, now);
assert.equal(clans.rows[0].id, clan.id);
assert.equal(clans.me.place, 1, "my clan's place");

// Deleting an account passes leadership on, or closes an empty group.
C.groupsForget(store, "off");
assert.notEqual(clan.leaderId, "off", "leadership passes to the next-highest member");
C.groupsForget(store, "lead");
assert.ok(!C.groupTables(store).groups.includes(team), "an empty team closes");
console.log("clans checks passed");
