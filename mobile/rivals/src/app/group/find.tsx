// Find a clan or team: search by name or tag, ask to join or follow.
import { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Screen } from "@/components/Screen";
import { Panel } from "@/components/ui";
import { GroupRow } from "@/components/GroupBits";
import { KIND_WORD, searchGroups, type GroupKind, type GroupSummary } from "@/lib/clans";
import { color, font } from "@/theme";

export default function FindGroup() {
  const params = useLocalSearchParams<{ kind?: GroupKind }>();
  const kind: GroupKind = params.kind === "team" ? "team" : "clan";
  const [q, setQ] = useState("");
  const [list, setList] = useState<GroupSummary[] | null>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => { const r = await searchGroups(kind, q); if (live) setList(r.ok ? r.groups : []); }, q ? 350 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [kind, q]);
  return (
    <Screen title={`Find a ${KIND_WORD[kind].one}`}>
      <TextInput value={q} onChangeText={setQ} placeholder="Name or tag" placeholderTextColor={color.faint} autoCorrect={false}
        style={{ height: 48, borderRadius: 24, paddingHorizontal: 18, backgroundColor: "#0d1433", borderWidth: 1.5, borderColor: color.border, color: "#fff", fontFamily: font.body, fontSize: 16 }} />
      {list === null ? null : list.length ? (
        <Panel dark style={{ paddingVertical: 4 }}>
          {list.map((g) => <GroupRow key={g.id} group={g} onPress={() => router.push({ pathname: "/group/[id]", params: { id: g.id } })} right={<Text style={{ fontFamily: font.bold, color: color.gold, fontSize: 13 }}>{g.size >= g.cap ? "Full" : "View"}</Text>} />)}
        </Panel>
      ) : (
        <View style={{ paddingVertical: 30 }}><Text style={{ textAlign: "center", color: color.muted, fontFamily: font.body }}>{q ? `No ${KIND_WORD[kind].one} matches "${q}".` : `No ${KIND_WORD[kind].one}s yet. Start the first one!`}</Text></View>
      )}
    </Screen>
  );
}
