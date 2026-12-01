// Test tools: only tester accounts (KOBA_TESTERS on the server) see this. Give yourself points, spins, boosts and
// shields, unlock every look, jump the streak to any day, claim today again, and chat with KOBA Tester to try GIFs.
import { useCallback, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Screen } from "@/components/Screen";
import { Button, ErrorText, Panel } from "@/components/ui";
import { buzz } from "@/components/fx";
import { api } from "@/lib/api";
import { n, type RewardsState } from "@/lib/rewards";
import { color, font } from "@/theme";

type Reply = { note?: string; matchId?: string; rewards: RewardsState };
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };

export default function TestTools() {
  const [r, setR] = useState<RewardsState | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [gifs, setGifs] = useState("Checking…");
  useFocusEffect(useCallback(() => {
    api<RewardsState>("/api/rewards").then((res) => res.ok && setR(res));
    api("/api/rivals/gifs?q=hello").then((res) => setGifs(res.ok ? "On: GIF search works." : `Off: ${res.error}`));
  }, []));

  const run = async (tool: string, body: Record<string, unknown> = {}) => {
    setError(""); setNote("");
    const res = await api<Reply>(`/api/test/${tool}`, { ...body, tz: tz() });
    if (!res.ok) return setError(res.error);
    buzz.tap();
    setR(res.rewards);
    setNote(res.note ?? "Done.");
    return res;
  };

  return (
    <Screen title="Test tools">
      <Text style={st.help}>Only tester accounts see this. Changes are real on your account.</Text>
      {note ? <Text style={st.note}>{note}</Text> : null}
      <ErrorText text={error} />

      <Panel style={st.panel}>
        <Text style={st.section}>REWARDS</Text>
        <Text style={st.now}>{n(r?.points ?? 0)} points · {r?.spins ?? 0} spins · {r?.boosts ?? 0} boosts · {r?.shields ?? 0} shields · {r?.owned.length ?? 0} looks</Text>
        <View style={st.row}>
          <Button label="+1K points" kind="gold" style={st.half} onPress={() => run("points", { amount: 1000 })} />
          <Button label="+5 spins" kind="gold" style={st.half} onPress={() => run("spins", { amount: 5 })} />
        </View>
        <View style={st.row}>
          <Button label="+3 boosts" kind="blue" style={st.half} onPress={() => run("boosts", { amount: 3 })} />
          <Button label="+3 shields" kind="blue" style={st.half} onPress={() => run("shields", { amount: 3 })} />
        </View>
        <Button label="Unlock every look" kind="green" onPress={() => run("unlock-looks")} />
        <View style={st.row}>
          <Button label="Rewards" kind="ghost" style={st.half} onPress={() => router.push("/rewards")} />
          <Button label="Wheel" kind="ghost" style={st.half} onPress={() => router.push("/spin")} />
        </View>
        <Text onPress={() => Alert.alert("Reset rewards?", "Points, spins, boosts, shields and looks go back to nothing.", [{ text: "Cancel", style: "cancel" }, { text: "Reset", style: "destructive", onPress: () => run("reset-rewards") }])} style={st.danger}>Reset rewards</Text>
      </Panel>

      <Panel style={st.panel}>
        <Text style={st.section}>DAILY STREAK</Text>
        <Text style={st.now}>Jump to a day: you land on it when you check in. 3, 7, 14 and 30 unlock badges; 7 and 14 give a free spin.</Text>
        <View style={st.row}>
          {[2, 6, 13, 29].map((d) => (
            <Button key={d} label={String(d + 1)} kind="ghost" style={st.quarter} onPress={async () => { if (await run("streak", { days: d })) router.push("/checkin"); }} />
          ))}
        </View>
        <View style={st.row}>
          <Button label="Claim again" kind="green" style={st.half} onPress={async () => { if (await run("recheckin")) router.push("/checkin"); }} />
          <Button label="Clear" kind="ghost" style={st.half} onPress={() => run("streak", { days: 0 })} />
        </View>
      </Panel>

      <Panel style={st.panel}>
        <Text style={st.section}>CHAT AND GIFS</Text>
        <Text style={st.now}>GIFs (KLIPY): {gifs}</Text>
        <Text style={st.now}>KOBA Tester is a built-in teammate that answers every message, and tells you when a GIF arrives.</Text>
        <Button label="Chat with KOBA Tester" kind="red" onPress={async () => {
          const res = await run("buddy");
          if (res?.matchId) router.push({ pathname: "/chat/[id]", params: { id: res.matchId, name: "KOBA Tester" } });
        }} />
      </Panel>
    </Screen>
  );
}

const st = StyleSheet.create({
  help: { fontFamily: font.body, fontSize: 13.5, color: color.muted, textAlign: "center" },
  note: { fontFamily: font.medium, fontSize: 14, color: "#7ff0b0", textAlign: "center" },
  panel: { padding: 14, gap: 10 },
  section: { fontFamily: font.bold, fontSize: 13, letterSpacing: 1, color: color.muted },
  now: { fontFamily: font.body, fontSize: 13.5, lineHeight: 19, color: "#dbe4ff" },
  row: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  quarter: { flex: 1, minWidth: 0 },
  danger: { fontFamily: font.bold, fontSize: 14, color: "#ff8f86", textAlign: "center", paddingVertical: 4 },
});
