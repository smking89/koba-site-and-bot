// Clans tab: your clan, your team, and the leaderboards.
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { TopBar } from "@/components/TopBar";
import { Backdrop, buzz } from "@/components/fx";
import { EmptyState } from "@/components/EmptyState";
import { Button, ErrorText, Panel } from "@/components/ui";
import { GroupPanel } from "@/components/GroupPanel";
import { CodeField, GroupRow } from "@/components/GroupBits";
import { Leaderboards } from "@/components/Leaderboards";
import { groupAction, joinWithCode, KIND_WORD, loadMine, type GroupKind, type Mine } from "@/lib/clans";
import { color, font } from "@/theme";

type Tab = "clan" | "team" | "boards";
const TABS: { key: Tab; label: string }[] = [
  { key: "clan", label: "CLAN" },
  { key: "team", label: "TEAM" },
  { key: "boards", label: "RANKINGS" },
];

/** No clan (or team) yet: invites waiting, join with a code, find one, or start one. */
function NoGroup({ kind, mine, reload }: { kind: GroupKind; mine: Mine; reload: () => void }) {
  const word = KIND_WORD[kind];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const invites = mine.invites.filter((g) => g.kind === kind);
  return (
    <View style={{ gap: 14 }}>
      {invites.length ? (
        <Panel highlight style={{ padding: 12, gap: 4 }}>
          <Text style={{ fontFamily: font.bold, fontSize: 13, color: color.gold, letterSpacing: 1, paddingHorizontal: 4 }}>INVITES</Text>
          {invites.map((g) => (
            <GroupRow key={g.id} group={g} onPress={() => router.push({ pathname: "/group/[id]", params: { id: g.id } })}
              right={<Button label="Join" kind="green" style={{ minWidth: 84 }} onPress={async () => { const r = await groupAction(g.id, "invite-answer", { accept: true }); if (r.ok) { buzz.win(); reload(); } else setError(r.error); }} />} />
          ))}
        </Panel>
      ) : null}
      <EmptyState art={kind === "clan" ? "leader" : "captain"} title={`No ${word.one} yet`} text={kind === "clan" ? "Start a clan, or join one with its 4-digit code. Clans have ranks, a tag and up to 50 players." : "Start a team for the players you run with, or join one with its code."}
        action={{ label: `Start a ${word.one}`, onPress: () => router.push({ pathname: "/group/edit", params: { kind } }) }} />
      <Panel style={{ padding: 16, gap: 10 }}>
        <Text style={{ fontFamily: font.heading, fontSize: 17, color: "#fff", textAlign: "center" }}>Have a code?</Text>
        <CodeField busy={busy} onSubmit={async (code) => {
          setBusy(true); setError("");
          const r = await joinWithCode(code, kind);
          setBusy(false);
          if (!r.ok) return setError(r.error);
          buzz.win();
          reload();
        }} />
        <ErrorText text={error} />
      </Panel>
      <Button label={`Find a ${word.one}`} kind="ghost" onPress={() => router.push({ pathname: "/group/find", params: { kind } })} />
    </View>
  );
}

export default function Clans() {
  const [tab, setTab] = useState<Tab>("clan");
  const [mine, setMine] = useState<Mine | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const reload = useCallback(async () => {
    const r = await loadMine();
    if (r.ok) setMine({ clan: r.clan, team: r.team, invites: r.invites });
  }, []);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  const group = tab === "clan" ? mine?.clan : tab === "team" ? mine?.team : null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top"]}>
      <Backdrop />
      <TopBar title="Clans" />
      <View style={{ flexDirection: "row", marginHorizontal: 16, padding: 4, borderRadius: 999, backgroundColor: "#0d1433", borderWidth: 1, borderColor: color.border }}>
        {TABS.map((t) => (
          <Pressable key={t.key} onPress={() => { setTab(t.key); reload(); }} accessibilityRole="tab" accessibilityState={{ selected: tab === t.key }}
            style={{ flex: 1, height: 38, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: tab === t.key ? color.red : "transparent" }}>
            <Text style={{ fontFamily: font.heading, fontSize: 14, letterSpacing: 0.5, color: tab === t.key ? "#fff" : color.muted }}>
              {t.label}{t.key !== "boards" && mine?.invites.some((g) => g.kind === t.key) && !mine?.[t.key as GroupKind] ? " •" : ""}
            </Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} tintColor="#fff" onRefresh={async () => { setRefreshing(true); await reload(); setRefreshing(false); }} />}>
        {tab === "boards" ? (
          <Leaderboards />
        ) : !mine ? (
          <Text style={{ textAlign: "center", color: color.muted, fontFamily: font.body, marginTop: 40 }}>Loading…</Text>
        ) : group ? (
          <GroupPanel key={group.id} group={group} onChange={(next) => { setMine((m) => (m ? { ...m, [tab]: next && next.me ? next : null } : m)); reload(); }} />
        ) : (
          <NoGroup kind={tab as GroupKind} mine={mine} reload={reload} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
