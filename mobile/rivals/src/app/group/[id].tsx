// Any clan or team: who's in it and their ranks; follow it, ask to join, or accept an invite.
import { useCallback, useState } from "react";
import { Text } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Screen } from "@/components/Screen";
import { GroupPanel } from "@/components/GroupPanel";
import { loadGroup, type GroupView } from "@/lib/clans";
import { color, font } from "@/theme";

export default function GroupPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [group, setGroup] = useState<GroupView | null>(null);
  const [error, setError] = useState("");
  useFocusEffect(useCallback(() => { loadGroup(id).then((r) => (r.ok ? setGroup(r.group) : setError(r.error))); }, [id]));
  return (
    <Screen title={group ? `[${group.tag}]` : ""}>
      {group ? <GroupPanel group={group} onChange={(next) => (next ? setGroup(next) : setError("It's closed now."))} /> : <Text style={{ textAlign: "center", color: color.muted, fontFamily: font.body, marginTop: 30 }}>{error || "Loading…"}</Text>}
    </Screen>
  );
}
