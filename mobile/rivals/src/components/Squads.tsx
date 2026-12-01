// The Squads list: post what you're looking for, and join other players' squads (opens a chat with them).
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { BrandIcon } from "./brand";
import { Avatar, Button, ErrorText, Panel } from "./ui";
import { EmptyState } from "./EmptyState";
import { joinSquad, loadSquads, postSquad, removeSquad, type Squad } from "@/lib/squads";
import { color, font } from "@/theme";

/** One-tap starters so nobody faces a blank box. */
const QUICK = [
  { label: "Duo tonight", text: "Looking for a duo tonight. Mic on, chill but we play to win.", slots: 1 },
  { label: "Trio for wipe", text: "Need 2 for a trio on wipe day. Mic on, active players only.", slots: 2 },
  { label: "Chill builder", text: "Builder looking for a relaxed group. Happy to farm and base design.", slots: 2 },
];

const left = (expiresAt: number, now: number) => {
  const mins = Math.max(0, Math.round((expiresAt - now) / 60_000));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m left` : `${mins}m left`;
};

export function Squads({ refreshKey, now }: { refreshKey: number; now: number }) {
  const [squads, setSquads] = useState<Squad[] | null>(null);
  const [text, setText] = useState("");
  const [game, setGame] = useState("");
  const [slots, setSlots] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [writing, setWriting] = useState(false);

  const refresh = useCallback(() => loadSquads().then((res) => setSquads(res.ok ? res.squads : [])), []);
  useEffect(() => {
    let alive = true;
    loadSquads().then((res) => alive && setSquads(res.ok ? res.squads : []));
    return () => { alive = false; };
  }, [refreshKey]);

  const post = async () => {
    setBusy(true);
    setError("");
    const res = await postSquad(text.trim(), slots, game.trim());
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setSquads(res.squads);
    setText("");
    setWriting(false);
  };
  const join = async (squad: Squad) => {
    const res = await joinSquad(squad.id);
    if (!res.ok) return setError(res.error);
    const openChat = () => router.push({ pathname: "/chat/[id]", params: { id: res.matchId, name: squad.poster.name, player: squad.poster.id } });
    refresh();
    if (squad.joined) return openChat();
    Alert.alert("Request sent", `${squad.poster.name} will see it in Chats.`, [{ text: "OK" }, { text: "Message", onPress: openChat }]);
  };

  const mine = squads?.find((s) => s.mine);
  const openComposer = (preset: string, presetSlots?: number, presetGame?: string) => {
    setText(preset);
    setSlots(presetSlots ?? 2);
    setGame(presetGame ?? "");
    setError("");
    setWriting(true);
  };
  return (
    <View style={{ gap: 12 }}>
      {writing ? (
        <Panel style={{ padding: 14, gap: 10 }}>
          <Text style={{ fontFamily: font.heading, fontSize: 18, color: "#fff" }}>Start a squad</Text>
          <TextInput value={text} onChangeText={setText} placeholder="Need 2 for a Trio, wipe tonight 7pm EST, mic on" placeholderTextColor={color.faint} multiline maxLength={140}
            style={{ minHeight: 70, borderRadius: 14, padding: 12, backgroundColor: "#0c1230", borderWidth: 1.5, borderColor: color.border, color: "#fff", fontFamily: font.body, fontSize: 15, textAlignVertical: "top" }} />
          <TextInput value={game} onChangeText={setGame} placeholder="Game (optional), e.g. Rust Console" placeholderTextColor={color.faint} maxLength={40}
            style={{ height: 46, borderRadius: 14, paddingHorizontal: 12, backgroundColor: "#0c1230", borderWidth: 1.5, borderColor: color.border, color: "#fff", fontFamily: font.body, fontSize: 15 }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ fontFamily: font.medium, color: color.soft, fontSize: 14 }}>Players needed</Text>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setSlots(n)} accessibilityRole="radio" accessibilityState={{ selected: slots === n }}
                style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: slots === n ? color.red : color.surface2 }}>
                <Text style={{ fontFamily: font.bold, color: "#fff" }}>{n}</Text>
              </Pressable>
            ))}
          </View>
          <ErrorText text={error} />
          <Button label={mine ? "Update squad" : "Post squad"} onPress={post} busy={busy} disabled={text.trim().length < 5} />
          <Text onPress={() => setWriting(false)} style={{ textAlign: "center", color: color.muted, fontFamily: font.bold, paddingVertical: 4 }}>Cancel</Text>
        </Panel>
      ) : squads?.length ? (
        <Button label={mine ? "Edit my squad" : "Start a squad"} onPress={() => openComposer(mine?.text ?? "", mine?.slots, mine?.game)} />
      ) : null}
      {!writing ? <ErrorText text={error} /> : null}
      {squads && !squads.length && !writing ? (
        <EmptyState art="chest" title="No squads up right now" text="Be first. Post what you need and players who want in will message you."
          action={{ label: "Start a squad", onPress: () => openComposer("") }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, marginTop: 6 }}>
            {QUICK.map((q) => (
              <Pressable key={q.label} onPress={() => openComposer(q.text, q.slots)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: "#141d40", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }}>
                <Text style={{ fontFamily: font.bold, fontSize: 13.5, color: "#fff" }}>{q.label}</Text>
              </Pressable>
            ))}
          </View>
        </EmptyState>
      ) : null}
      {(squads ?? []).map((squad) => (
        <Panel key={squad.id} style={{ padding: 14, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Avatar src={squad.poster.avatar} size={44} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <BrandIcon name={squad.poster.platform} size={14} />
                <Text style={{ fontFamily: font.bold, fontSize: 16, color: "#fff" }}>{squad.poster.name}</Text>
              </View>
              <Text style={{ fontFamily: font.body, fontSize: 12.5, color: color.muted }}>
                {[squad.game, squad.poster.region, left(squad.expiresAt, now)].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(47,210,122,0.15)" }}>
              <Text style={{ fontFamily: font.bold, fontSize: 12.5, color: color.green }}>Needs {squad.slots}</Text>
            </View>
          </View>
          <Text style={{ fontFamily: font.body, fontSize: 15.5, lineHeight: 22, color: "#fff" }}>{squad.text}</Text>
          {squad.mine ? (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: font.medium, color: color.soft }}>{squad.interested ? `${squad.interested} player${squad.interested === 1 ? "" : "s"} messaged you` : "Your post"}</Text>
              <Text onPress={async () => { const r = await removeSquad(squad.id); if (r.ok) setSquads(r.squads); }} style={{ fontFamily: font.bold, color: color.red }}>Close squad</Text>
            </View>
          ) : (
            <Button label={squad.joined ? "Message" : "Ask to join"} kind={squad.joined ? "ghost" : "green"} onPress={() => join(squad)} />
          )}
        </Panel>
      ))}
    </View>
  );
}
