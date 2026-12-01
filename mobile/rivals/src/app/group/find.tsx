// Find a clan or team: search by name or tag, ask to join or follow. With ?team=<id> it's a team captain picking a
// clan for the team: each clan gets an "Ask" button that sends the team's request.
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Screen } from "@/components/Screen";
import { ErrorText, Panel } from "@/components/ui";
import { buzz } from "@/components/fx";
import { GroupRow } from "@/components/GroupBits";
import { groupAction, KIND_WORD, searchGroups, type GroupKind, type GroupSummary } from "@/lib/clans";
import { color, font } from "@/theme";

export default function FindGroup() {
  const params = useLocalSearchParams<{ kind?: GroupKind; team?: string }>();
  const kind: GroupKind = params.team ? "clan" : params.kind === "team" ? "team" : "clan";
  const [error, setError] = useState("");
  const ask = async (clan: GroupSummary) => {
    setError("");
    const r = await groupAction(params.team!, "clan-join", { clanId: clan.id });
    if (!r.ok) return setError(r.error);
    buzz.win();
    router.back();
  };
  const [q, setQ] = useState("");
  const [list, setList] = useState<GroupSummary[] | null>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => { const r = await searchGroups(kind, q); if (live) setList(r.ok ? r.groups : []); }, q ? 350 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [kind, q]);
  return (
    <Screen title={params.team ? "Pick a clan for your team" : `Find a ${KIND_WORD[kind].one}`}>
      <ErrorText text={error} />
      <TextInput value={q} onChangeText={setQ} placeholder="Name or tag" placeholderTextColor={color.faint} autoCorrect={false}
        style={{ height: 48, borderRadius: 24, paddingHorizontal: 18, backgroundColor: "#0d1433", borderWidth: 1.5, borderColor: color.border, color: "#fff", fontFamily: font.body, fontSize: 16 }} />
      {list === null ? null : list.length ? (
        <Panel dark style={{ paddingVertical: 4 }}>
          {list.map((g) => <GroupRow key={g.id} group={g} onPress={() => router.push({ pathname: "/group/[id]", params: { id: g.id } })} right={params.team ? (
            <Pressable onPress={() => ask(g)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Ask ${g.name} to take your team`}><Text style={{ fontFamily: font.bold, color: color.gold, fontSize: 13 }}>Ask</Text></Pressable>
          ) : <Text style={{ fontFamily: font.bold, color: color.gold, fontSize: 13 }}>{g.size >= g.cap ? "Full" : "View"}</Text>} />)}
        </Panel>
      ) : (
        <View style={{ paddingVertical: 30 }}><Text style={{ textAlign: "center", color: color.muted, fontFamily: font.body }}>{q ? `No ${KIND_WORD[kind].one} matches "${q}".` : `No ${KIND_WORD[kind].one}s yet. Start the first one!`}</Text></View>
      )}
    </Screen>
  );
}
