// Players you've blocked: they can't see you, follow you, match with you or join your clan. Unblock any time.
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Screen } from "@/components/Screen";
import { Avatar, Button, Panel } from "@/components/ui";
import { loadBlocked, setBlock } from "@/lib/clans";
import type { Player } from "@/lib/types";
import { color, font } from "@/theme";

export default function Blocked() {
  const [players, setPlayers] = useState<Player[] | null>(null);
  const load = useCallback(() => { loadBlocked().then((r) => setPlayers(r.ok ? r.players : [])); }, []);
  useFocusEffect(load);
  return (
    <Screen title="Blocked players">
      <Text style={{ fontFamily: font.body, fontSize: 13.5, color: color.muted }}>Blocked players can&apos;t see you, follow you, match with you or join your clan or team.</Text>
      {players === null ? null : players.length ? (
        <Panel dark style={{ paddingVertical: 4 }}>
          {players.map((p) => (
            <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: 12 }}>
              <Avatar src={p.avatar} size={40} />
              <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 15, color: "#fff" }} numberOfLines={1}>{p.name}</Text>
              <Button label="Unblock" kind="ghost" style={{ minWidth: 100 }} onPress={async () => { const r = await setBlock(p.id, false); if (r.ok) load(); }} />
            </View>
          ))}
        </Panel>
      ) : (
        <Text style={{ textAlign: "center", color: color.muted, fontFamily: font.body, marginTop: 30 }}>You haven&apos;t blocked anyone.</Text>
      )}
    </Screen>
  );
}
