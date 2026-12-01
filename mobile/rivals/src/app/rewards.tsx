// Rewards: KOBA Points, free spins, profile boosts, streak shields, and the card looks you've won (tap one to wear it).
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { Check, Lock } from "lucide-react-native";
import { Screen } from "@/components/Screen";
import { Button, ErrorText, Panel } from "@/components/ui";
import { CountUp, buzz } from "@/components/fx";
import { LookSwatch } from "@/components/Looks";
import { equipLook, KIND_LABEL, loadRewards, n, PRIZE_ICON, startBoost, type LookKind, type RewardsState } from "@/lib/rewards";
import { color, font } from "@/theme";

const KINDS: LookKind[] = ["frame", "name", "ring", "background"];

function minutesLeft(until: number) {
  const m = Math.max(1, Math.round((until - Date.now()) / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

export default function Rewards() {
  const [r, setR] = useState<RewardsState | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  useFocusEffect(useCallback(() => {
    loadRewards().then((res) => (res.ok ? setR(res) : setError(res.error)));
  }, []));

  const wear = async (kind: LookKind, id: string | null) => {
    setError("");
    const res = await equipLook(kind, id);
    if (!res.ok) return setError(res.error);
    buzz.tap();
    setR(res.rewards);
  };
  const boost = async () => {
    setError("");
    const res = await startBoost();
    if (!res.ok) return setError(res.error);
    buzz.win();
    setR(res.rewards);
    setNote("Boost on. Your card shows first to other players for the next hour.");
  };

  return (
    <Screen title="Rewards">
      <Panel highlight style={{ padding: 16, alignItems: "center", gap: 4 }}>
        <Image source={PRIZE_ICON.coin} style={{ width: 64, height: 64 }} contentFit="contain" />
        <CountUp to={r?.points ?? 0} format={n} style={st.points} />
        <Text style={st.pointsLabel}>KOBA POINTS</Text>
        <Text style={st.small}>{n(r?.lifetime ?? 0)} earned in all. Earned by checking in every day; they can&apos;t be bought.</Text>
      </Panel>

      {note ? <Text style={st.note}>{note}</Text> : null}
      <ErrorText text={error} />

      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}><Panel style={st.item}>
          <Image source={PRIZE_ICON.star} style={st.itemArt} contentFit="contain" />
          <Text style={st.itemCount}>{r?.spins ?? 0}</Text>
          <Text style={st.itemLabel}>Free spins</Text>
          <Button label="Spin" kind="gold" disabled={!r?.spins} onPress={() => router.push("/spin")} style={st.itemBtn} />
        </Panel></View>
        <View style={{ flex: 1, minWidth: 0 }}><Panel style={st.item}>
          <Image source={PRIZE_ICON.boost} style={st.itemArt} contentFit="contain" />
          <Text style={st.itemCount}>{r?.boosts ?? 0}</Text>
          <Text style={st.itemLabel}>{r?.boostUntil ? `On: ${minutesLeft(r.boostUntil)}` : "Boosts"}</Text>
          <Button label={r?.boostUntil ? "Add" : "Use"} kind="blue" disabled={!r?.boosts} onPress={boost} style={st.itemBtn} />
        </Panel></View>
        <View style={{ flex: 1, minWidth: 0 }}><Panel style={st.item}>
          <Image source={PRIZE_ICON.shield} style={st.itemArt} contentFit="contain" />
          <Text style={st.itemCount}>{r?.shields ?? 0}</Text>
          <Text style={st.itemLabel}>Shields</Text>
          <Text style={st.itemHint}>Used for you if you miss a day</Text>
        </Panel></View>
      </View>
      {!r?.spins ? <Text style={st.small}>Every 7th day in a row gives you a free spin, and so does day 30. Open the wheel to see what you can win.</Text> : null}
      <Text onPress={() => router.push("/spin")} style={st.link}>See the wheel and its odds</Text>

      {KINDS.map((kind) => {
        const all = r?.looks.filter((l) => l.kind === kind) ?? [];
        const on = r?.equipped[kind];
        return (
          <View key={kind} style={{ gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={[st.section, { flex: 1 }]}>{KIND_LABEL[kind].toUpperCase()}</Text>
              {on ? <Text onPress={() => wear(kind, null)} style={st.off}>Take off</Text> : null}
            </View>
            <View style={st.grid}>
              {all.map((look) => {
                const owned = r?.owned.includes(look.id);
                const wearing = on === look.id;
                return (
                  <Pressable key={look.id} onPress={() => (owned && !wearing ? wear(kind, look.id) : undefined)} disabled={!owned}
                    accessibilityRole="button" accessibilityLabel={`${look.name}${owned ? (wearing ? ", wearing" : ", tap to wear") : ", not won yet"}`}
                    style={st.cell}>
                    {/* The lock sits in the middle of the tile, on the faded swatch, with nothing behind it. */}
                    <View style={[st.swatch, wearing && st.swatchOn]}>
                      <View style={!owned ? { opacity: 0.4 } : undefined}><LookSwatch look={look} size={58} /></View>
                      {!owned ? <View style={st.lock} pointerEvents="none"><Lock size={20} color="#fff" strokeWidth={2.5} /></View> : null}
                      {wearing ? <View style={st.tick}><Check size={13} color="#06210f" strokeWidth={3} /></View> : null}
                    </View>
                    <Text numberOfLines={1} style={[st.cellName, !owned && { color: color.muted }]}>{look.name.replace(/ (frame|name|ring|card)$/, "")}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
      <Text style={st.small}>Win looks on the wheel. Everyone sees the ones you wear: on your card in the deck, on your profile and on your public page.</Text>

      {r?.history.length ? (
        <Panel dark style={{ padding: 14, gap: 6 }}>
          <Text style={st.section}>RECENT</Text>
          {r.history.slice(0, 6).map((h) => <Text key={`${h.at}-${h.label}`} style={st.history}>{h.label}</Text>)}
        </Panel>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  points: { fontFamily: font.display, fontSize: 46, color: color.gold, textShadowColor: "rgba(10,16,60,0.8)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  pointsLabel: { fontFamily: font.heading, fontSize: 13, letterSpacing: 1.5, color: "#fff" },
  small: { fontFamily: font.body, fontSize: 13, lineHeight: 19, color: color.muted, textAlign: "center" },
  note: { fontFamily: font.medium, fontSize: 14, color: "#7ff0b0", textAlign: "center" },
  item: { padding: 10, alignItems: "center", gap: 2, minHeight: 190 },
  itemArt: { width: 44, height: 44 },
  itemCount: { fontFamily: font.display, fontSize: 26, color: "#fff" },
  itemLabel: { fontFamily: font.bold, fontSize: 12.5, color: color.soft, textAlign: "center" },
  itemHint: { fontFamily: font.body, fontSize: 11, color: color.muted, textAlign: "center", marginTop: 4 },
  itemBtn: { alignSelf: "stretch", marginTop: 6, minHeight: 40 },
  link: { fontFamily: font.bold, fontSize: 14, color: color.gold, textAlign: "center" },
  section: { fontFamily: font.bold, fontSize: 13, letterSpacing: 1, color: color.muted },
  off: { fontFamily: font.bold, fontSize: 13, color: "#ff8f86" },
  // Four tiles to a row, spread evenly across the screen.
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  cell: { width: "25%", alignItems: "center", gap: 6 },
  swatch: { width: 70, height: 70, alignItems: "center", justifyContent: "center", borderRadius: 20, borderWidth: 2, borderColor: "transparent" },
  swatchOn: { borderColor: color.green, backgroundColor: "rgba(47,210,122,0.1)" },
  cellName: { fontFamily: font.bold, fontSize: 11.5, color: "#fff" },
  tick: { position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: color.green, alignItems: "center", justifyContent: "center" },
  lock: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  history: { fontFamily: font.body, fontSize: 13.5, color: color.soft },
});
