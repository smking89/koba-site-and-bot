// One clan or team: its crest and score, the join code, invites, requests, and members grouped by rank.
// Members see the code; what else you see depends on your rank's permissions (the leader has them all).
// Clans list their teams (and team requests); teams show their clan, or let the captain join one.
import { useState } from "react";
import { Alert, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Avatar, Button, ErrorText, Panel } from "./ui";
import { BrandIcon } from "./brand";
import { CountUp, PopIn, buzz } from "./fx";
import { CodeField, GroupCrest, GroupRow, RankBadge } from "./GroupBits";
import { groupAction, KIND_WORD, reportPlayer, setBlock, setFollow, type GroupMember, type GroupView, type Perm } from "@/lib/clans";
import { color, font } from "@/theme";

export function GroupPanel({ group, onChange }: { group: GroupView; onChange: (next: GroupView | null) => void }) {
  const word = KIND_WORD[group.kind];
  const [inviteName, setInviteName] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const run = async (action: string, body: Record<string, unknown> = {}, done?: string) => {
    setError("");
    const res = await groupAction(group.id, action, body);
    if (!res.ok) return setError(res.error);
    if (done) { setNote(done); buzz.tap(); }
    onChange(res.group);
  };
  const rankById = new Map(group.ranks.map((r) => [r.id, r]));
  const myRank = group.me ? rankById.get(group.me.rankId) : undefined;
  const can = (p: Perm) => Boolean(group.me && (group.me.leader || group.me.perms?.includes(p)));
  const openGroup = (id: string) => router.push({ pathname: "/group/[id]", params: { id } });

  // Tap a member: what you're allowed to do to them.
  const memberMenu = (m: GroupMember) => {
    const theirs = rankById.get(m.rankId);
    const below = Boolean(group.me && !m.leader && (group.me.leader || (theirs?.level ?? 0) < (myRank?.level ?? 0)));
    const options: { text: string; style?: "destructive" | "cancel"; onPress?: () => void }[] = [];
    if (below && can("promote")) {
      options.push({ text: "Promote", onPress: () => run("member", { accountId: m.id, action: "promote" }, `${m.name} promoted.`) });
      options.push({ text: "Demote", onPress: () => run("member", { accountId: m.id, action: "demote" }, `${m.name} demoted.`) });
    }
    if (group.me?.leader && !m.leader) {
      options.push({ text: "Make leader", onPress: () => Alert.alert(`Make ${m.name} the leader?`, `You'll move down to the next rank.`, [{ text: "Cancel", style: "cancel" }, { text: "Make leader", onPress: () => run("transfer", { accountId: m.id }, `${m.name} leads the ${word.one} now.`) }]) });
    }
    options.push({ text: "Follow", onPress: async () => { const r = await setFollow("player", m.id, true); setNote(r.ok ? `Following ${m.name}.` : r.error); } });
    if (below && can("remove")) options.push({ text: `Remove from ${word.one}`, style: "destructive", onPress: () => run("member", { accountId: m.id, action: "remove" }, `${m.name} removed.`) });
    options.push({ text: "Block", style: "destructive", onPress: async () => { const r = await setBlock(m.id, true); setNote(r.ok ? `${m.name} is blocked.` : r.error); } });
    options.push({ text: "Report", style: "destructive", onPress: async () => { const r = await reportPlayer(m.id, "Other"); setNote(r.ok ? `Thanks. ${m.name} was reported to KOBA staff and blocked.` : r.error); } });
    options.push({ text: "Cancel", style: "cancel" });
    Alert.alert(m.name, `${theirs?.name ?? ""}${m.leader ? ` · ${word.One} leader` : ""}`, options);
  };

  const byRank = group.ranks.map((rank) => ({ rank, people: group.members.filter((m) => m.rankId === rank.id) })).filter((x) => x.people.length);

  return (
    <View style={{ gap: 14 }}>
      <PopIn from={0.9}>
        <Panel highlight style={{ padding: 16, alignItems: "center", gap: 6 }}>
          <GroupCrest kind={group.kind} avatar={group.avatar} tag={group.tag} size={92} />
          <Text style={st.name}>{group.name}</Text>
          <Text style={st.meta}>[{group.tag}] · {group.region} · {group.size}/{group.cap} players · {group.followers} following</Text>
          {group.about ? <Text style={st.about}>{group.about}</Text> : null}
          <Text style={st.scoreLabel}>COMBINED KOBA SCORE</Text>
          <CountUp to={group.score} format={(n) => n.toLocaleString("en-US")} style={st.score} />
          {myRank ? (
            <View style={st.myRank}>
              <RankBadge icon={myRank.icon} size={26} />
              <Text style={st.myRankText}>{myRank.name}</Text>
            </View>
          ) : null}
        </Panel>
      </PopIn>

      {note ? <Text style={st.note}>{note}</Text> : null}
      <ErrorText text={error} />

      {group.me ? (
        <>
          {group.code ? (
            <Panel style={{ padding: 14, gap: 10 }}>
              <Text style={st.section}>JOIN CODE</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text style={st.code} accessibilityLabel={`Join code ${group.code.split("").join(" ")}`}>{group.code}</Text>
                <View style={{ flex: 1 }} />
                <Button label="Share" kind="ghost" style={{ minWidth: 96 }} onPress={() => Share.share({ message: `Join my ${word.one} ${group.name} [${group.tag}] on KOBA Rivals with code ${group.code}.` })} />
              </View>
              {can("code") ? <Text onPress={() => run("code", {}, "New code made. The old one stops working.")} style={st.link}>Make a new code</Text> : null}
            </Panel>
          ) : null}

          {can("invite") ? (
            <Panel style={{ padding: 14, gap: 10 }}>
              <Text style={st.section}>INVITE A PLAYER</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput value={inviteName} onChangeText={setInviteName} placeholder="Their username" placeholderTextColor={color.faint} autoCapitalize="none" autoCorrect={false} style={st.input} />
                <Button label="Invite" kind="red" style={{ minWidth: 96 }} disabled={inviteName.trim().length < 3}
                  onPress={() => run("invite", { username: inviteName.trim().replace(/^@/, "") }, `Invite sent to @${inviteName.trim().replace(/^@/, "")}.`).then(() => setInviteName(""))} />
              </View>
              {group.invites ? <Text style={st.small}>{group.invites} invite{group.invites === 1 ? "" : "s"} waiting for an answer.</Text> : null}
            </Panel>
          ) : null}

          {group.requests?.length ? (
            <Panel style={{ padding: 14, gap: 8 }}>
              <Text style={st.section}>WANT TO JOIN · {group.requests.length}</Text>
              {group.requests.map((p) => (
                <View key={p.id} style={st.member}>
                  <Avatar src={p.avatar} size={40} />
                  <Text style={[st.memberName, { flex: 1 }]} numberOfLines={1}>{p.name}</Text>
                  <Button label="Accept" kind="green" style={{ minWidth: 88 }} onPress={() => run("request-answer", { accountId: p.id, accept: true }, `${p.name} joined.`)} />
                  <Pressable onPress={() => run("request-answer", { accountId: p.id, accept: false })} hitSlop={8} accessibilityLabel={`Decline ${p.name}`}><Text style={st.link}>No</Text></Pressable>
                </View>
              ))}
            </Panel>
          ) : null}
        </>
      ) : (
        <View style={{ gap: 10 }}>
          {group.invited ? (
            <Button label={`Join ${group.name}`} kind="green" onPress={() => run("invite-answer", { accept: true }, `You joined ${group.name}.`)} />
          ) : (
            <Button label={group.requested ? "Request sent" : "Ask to join"} kind="green" disabled={group.requested || group.size >= group.cap}
              onPress={() => run("request", {}, "Request sent. The leader will see it.")} />
          )}
          <Button label={group.following ? "Following" : `Follow ${word.one}`} kind="ghost"
            onPress={async () => { const r = await setFollow(group.kind, group.id, !group.following); if (r.ok) onChange({ ...group, following: !group.following, followers: group.followers + (group.following ? -1 : 1) }); }} />
        </View>
      )}

      {group.kind === "clan" && group.teamRequests?.length ? (
        <Panel style={{ padding: 10, gap: 4 }}>
          <Text style={[st.section, { paddingHorizontal: 4 }]}>TEAMS ASKING TO JOIN · {group.teamRequests.length}</Text>
          {group.teamRequests.map((t) => (
            <GroupRow key={t.id} group={t} onPress={() => openGroup(t.id)}
              right={
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Button label="Accept" kind="green" style={{ minWidth: 84 }} onPress={() => run("team-answer", { teamId: t.id, accept: true }, `${t.name} joined the clan.`)} />
                  <Pressable onPress={() => run("team-answer", { teamId: t.id, accept: false })} hitSlop={8} accessibilityLabel={`Decline ${t.name}`}><Text style={st.link}>No</Text></Pressable>
                </View>
              } />
          ))}
        </Panel>
      ) : null}

      {group.kind === "clan" && group.teams?.length ? (
        <View style={{ gap: 6 }}>
          <Text style={st.section}>TEAMS · {group.teams.length}</Text>
          <Panel dark style={{ paddingVertical: 2 }}>
            {group.teams.map((t) => (
              <GroupRow key={t.id} group={t} onPress={() => openGroup(t.id)}
                right={can("teams") ? (
                  <Pressable hitSlop={8} accessibilityLabel={`Remove ${t.name} from the clan`}
                    onPress={() => Alert.alert(`Remove ${t.name}?`, "The team stays together, it just leaves your clan.", [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => run("team-remove", { teamId: t.id }, `${t.name} left the clan.`) }])}>
                    <Text style={[st.link, { color: "#ff8f86" }]}>Remove</Text>
                  </Pressable>
                ) : undefined} />
            ))}
          </Panel>
        </View>
      ) : null}

      {group.kind === "team" && group.me ? (
        group.clan ? (
          <View style={{ gap: 6 }}>
            <Text style={st.section}>OUR CLAN</Text>
            <Panel dark style={{ paddingVertical: 2 }}>
              <GroupRow group={group.clan} onPress={() => openGroup(group.clan!.id)}
                right={group.me.leader ? (
                  <Pressable hitSlop={8} accessibilityLabel="Take the team out of the clan"
                    onPress={() => Alert.alert(`Leave ${group.clan!.name}?`, "Your team stays together, it just leaves the clan.", [{ text: "Cancel", style: "cancel" }, { text: "Leave clan", style: "destructive", onPress: () => run("clan-leave", {}, `${group.name} left the clan.`) }])}>
                    <Text style={[st.link, { color: "#ff8f86" }]}>Leave</Text>
                  </Pressable>
                ) : undefined} />
            </Panel>
          </View>
        ) : group.clanRequested ? (
          <Panel style={{ padding: 10, gap: 4 }}>
            <Text style={[st.section, { paddingHorizontal: 4 }]}>WAITING ON A CLAN</Text>
            <GroupRow group={group.clanRequested} onPress={() => openGroup(group.clanRequested!.id)} right={<Text style={st.small}>Asked</Text>} />
          </Panel>
        ) : group.me.leader ? (
          <Panel style={{ padding: 16, gap: 10 }}>
            <Text style={{ fontFamily: font.heading, fontSize: 17, color: "#fff", textAlign: "center" }}>Join a clan as a team</Text>
            <Text style={[st.small, { textAlign: "center" }]}>Got the clan&apos;s code? Your team joins straight away. No code? Ask a clan instead.</Text>
            <CodeField onSubmit={(code) => run("clan-join", { code }, "Your team joined the clan.")} />
            <Button label="Find a clan" kind="ghost" onPress={() => router.push({ pathname: "/group/find", params: { kind: "clan", team: group.id } })} />
          </Panel>
        ) : null
      ) : null}

      <Text style={st.section}>MEMBERS · {group.size}</Text>
      {byRank.map(({ rank, people }) => (
        <View key={rank.id} style={{ gap: 6 }}>
          <View style={st.rankHead}>
            <RankBadge icon={rank.icon} size={30} />
            <Text style={st.rankName}>{rank.name}</Text>
            <Text style={st.small}>{people.length}</Text>
          </View>
          <Panel dark style={{ paddingVertical: 4 }}>
            {people.map((m, i) => (
              <PopIn key={m.id} delay={i * 40} from={0.95}>
                <Pressable onPress={() => (m.you ? undefined : memberMenu(m))} style={({ pressed }) => [st.member, pressed && { opacity: 0.75 }]} accessibilityRole="button" accessibilityLabel={`${m.name}, ${rank.name}`}>
                  <Avatar src={m.avatar} size={40} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.memberName} numberOfLines={1}>{m.name}{m.leader ? "  ★" : ""}</Text>
                    <Text style={st.small} numberOfLines={1}>{m.region} · <Text style={{ color: color.gold }}>{m.score.toLocaleString("en-US")}</Text></Text>
                  </View>
                  <BrandIcon name={m.platform} size={16} />
                  <RankBadge icon={rank.icon} size={24} />
                </Pressable>
              </PopIn>
            ))}
          </Panel>
        </View>
      ))}

      {group.me ? (
        <View style={{ gap: 10, marginTop: 6 }}>
          {can("edit") || group.me.leader ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              {can("edit") ? <Button label={`Edit ${word.one}`} kind="ghost" style={{ flex: 1 }} onPress={() => router.push({ pathname: "/group/edit", params: { id: group.id, kind: group.kind } })} /> : null}
              {group.me.leader ? <Button label="Ranks" kind="ghost" style={{ flex: 1 }} onPress={() => router.push({ pathname: "/group/ranks", params: { id: group.id } })} /> : null}
            </View>
          ) : null}
          <Text
            onPress={() =>
              Alert.alert(
                group.me?.leader && group.size === 1 ? `Close ${group.name}?` : `Leave ${group.name}?`,
                group.me?.leader && group.size > 1 ? `Make someone else the leader first (tap a member), or close the ${word.one}.` : undefined,
                [
                  { text: "Cancel", style: "cancel" },
                  ...(group.me?.leader && group.size > 1
                    ? [{ text: `Close ${word.one}`, style: "destructive" as const, onPress: () => run("close", {}, `${group.name} is closed.`) }]
                    : [{ text: group.me?.leader ? "Close" : "Leave", style: "destructive" as const, onPress: () => run("leave", {}, `You left ${group.name}.`) }]),
                ],
              )
            }
            style={[st.link, { color: "#ff8f86", textAlign: "center", paddingVertical: 8 }]}
          >
            {group.me.leader && group.size > 1 ? `Close ${word.one}` : group.me.leader ? `Close ${word.one}` : `Leave ${word.one}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  name: { fontFamily: font.display, fontSize: 30, color: "#fff", textAlign: "center", marginTop: 4, textShadowColor: "rgba(0,0,0,0.5)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  meta: { fontFamily: font.medium, fontSize: 13, color: color.soft, textAlign: "center" },
  about: { fontFamily: font.body, fontSize: 14, color: color.soft, textAlign: "center", marginTop: 2 },
  scoreLabel: { fontFamily: font.heading, fontSize: 12, letterSpacing: 1, color: color.muted, marginTop: 8 },
  score: { fontFamily: font.heading, fontSize: 34, color: color.gold, textShadowColor: "rgba(10,16,60,0.8)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  myRank: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(4,8,30,0.4)" },
  myRankText: { fontFamily: font.bold, fontSize: 13, color: "#fff" },
  section: { fontFamily: font.bold, fontSize: 13, color: color.muted, letterSpacing: 1 },
  code: { fontFamily: font.display, fontSize: 40, letterSpacing: 8, color: color.gold },
  link: { fontFamily: font.bold, fontSize: 14, color: color.gold },
  small: { fontFamily: font.body, fontSize: 12.5, color: color.muted },
  note: { fontFamily: font.medium, fontSize: 14, color: "#7ff0b0", textAlign: "center" },
  input: { flex: 1, height: 48, borderRadius: 24, paddingHorizontal: 16, backgroundColor: "#0d1433", borderWidth: 1.5, borderColor: color.border, color: "#fff", fontFamily: font.body, fontSize: 16 },
  rankHead: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  rankName: { flex: 1, fontFamily: font.heading, fontSize: 16, color: "#fff" },
  member: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 12 },
  memberName: { fontFamily: font.bold, fontSize: 15, color: "#fff" },
});
