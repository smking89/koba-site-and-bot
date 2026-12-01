// The Squads list: post what you're looking for, and join other players' squads (opens a chat with them).
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { BrandIcon } from "./brand";
import { Avatar, Button, ErrorText, Panel } from "./ui";
import { joinSquad, loadSquads, postSquad, removeSquad, type Squad } from "@/lib/squads";
import { color, font } from "@/theme";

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
    router.push({ pathname: "/chat/[id]", params: { id: res.matchId, name: squad.poster.name } });
    refresh();
  };

  const mine = squads?.find((s) => s.mine);
  return (
    <View style={{ gap: 12 }}>
      {writing ? (
        <Panel style={{ padding: 14, gap: 10 }}>
          <Text style={{ fontFamily: font.heading, fontSize: 18, color: "#fff" }}>Post a squad</Text>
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
          <Button label={mine ? "Replace my post" : "Post squad"} onPress={post} busy={busy} disabled={text.trim().length < 5} />
          <Text onPress={() => setWriting(false)} style={{ textAlign: "center", color: color.muted, fontFamily: font.bold, paddingVertical: 4 }}>Cancel</Text>
        </Panel>
      ) : (
        <Button label={mine ? "Edit my squad post" : "Post a squad"} onPress={() => { setText(mine?.text ?? ""); setGame(mine?.game ?? ""); setSlots(mine?.slots ?? 2); setWriting(true); }} />
      )}
      {!writing ? <ErrorText text={error} /> : null}
      {squads && !squads.length ? (
        <Text style={{ textAlign: "center", color: color.muted, fontFamily: font.body, fontSize: 15, marginTop: 30 }}>No squads right now. Post one and players who want in will message you.</Text>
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
              <Text onPress={async () => { const r = await removeSquad(squad.id); if (r.ok) setSquads(r.squads); }} style={{ fontFamily: font.bold, color: color.red }}>Remove</Text>
            </View>
          ) : (
            <Button label={squad.joined ? "Open chat" : "Join"} kind={squad.joined ? "blue" : "green"} onPress={() => join(squad)} />
          )}
        </Panel>
      ))}
    </View>
  );
}
