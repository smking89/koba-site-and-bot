// The free-spin wheel: eight pockets (points, a profile boost, a card look, a streak shield), the odds shown under it.
// Spins come from check-ins (every 7th day in a row, and day 30). They can't be bought.
import { useEffect, useState } from "react";
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import { ChevronLeft } from "lucide-react-native";
import { Button, ErrorText, Panel } from "@/components/ui";
import { Backdrop, BigTitle, Confetti, PopIn, Rays, buzz } from "@/components/fx";
import { LookSwatch } from "@/components/Looks";
import { equipLook, loadRewards, n, PRIZE_ICON, spinWheel, WHEEL_ART, type RewardsState, type Won } from "@/lib/rewards";
import { play } from "@/lib/sound";
import { color, font } from "@/theme";

const POCKETS = 8;
const SLICE = 360 / POCKETS;

/** The wheel itself: pockets drawn around the centre, prize icon and label in each, rotated by `turn` (degrees). */
function Wheel({ size, pockets, turn }: { size: number; pockets: RewardsState["wheel"]; turn: Animated.AnimatedInterpolation<string> | string }) {
  const r = size / 2;
  // The pocket picture is a 45° slice 326 × 425 with its point at the bottom: point at the centre, arc on the rim.
  const wedgeW = r * (326 / 425);
  return (
    <View style={{ width: size, height: size }}>
      <Image source={WHEEL_ART.glow} style={{ position: "absolute", left: -size * 0.2, top: -size * 0.2, width: size * 1.4, height: size * 1.4, opacity: 0.9 }} contentFit="contain" />
      <Image source={WHEEL_ART.edge} style={{ position: "absolute", left: -size * 0.055, top: -size * 0.055, width: size * 1.11, height: size * 1.11 }} contentFit="contain" />
      <Animated.View style={{ position: "absolute", width: size, height: size, transform: [{ rotate: turn }] }}>
        {pockets.map((p, i) => (
          <View key={i} style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${i * SLICE}deg` }] }]}>
            <Image source={WHEEL_ART.pocket[i % 2]} style={{ position: "absolute", left: r - wedgeW / 2, top: 0, width: wedgeW, height: r }} contentFit="fill" />
            <View style={{ position: "absolute", left: r - size * 0.11, top: size * 0.07, width: size * 0.22, alignItems: "center" }}>
              <Image source={PRIZE_ICON[p.icon]} style={{ width: size * 0.12, height: size * 0.12 }} contentFit="contain" />
              <Text numberOfLines={2} style={[st.pocketText, { fontSize: Math.max(9, size * 0.032) }]}>{p.label.replace("Profile ", "").replace("Streak ", "")}</Text>
            </View>
          </View>
        ))}
        <Image source={WHEEL_ART.border} style={StyleSheet.absoluteFill} contentFit="contain" />
      </Animated.View>
      <Image source={WHEEL_ART.innerShadow} style={StyleSheet.absoluteFill} contentFit="contain" pointerEvents="none" />
      {/* The winning pocket's frame stays at the top while the wheel turns under it. */}
      {/* Sized so its arc frames the top pocket and its gold ball sits behind the centre button. */}
      <Image source={WHEEL_ART.pointer} style={{ position: "absolute", left: r - (r * 1.25 * 382) / 593 / 2, top: -r * 0.08, width: (r * 1.25 * 382) / 593, height: r * 1.25 }} contentFit="contain" pointerEvents="none" />
      <Image source={WHEEL_ART.button} style={{ position: "absolute", left: r - size * 0.11, top: r - size * 0.11, width: size * 0.22, height: size * 0.22 }} contentFit="contain" pointerEvents="none" />
    </View>
  );
}

export default function Spin() {
  const { width } = useWindowDimensions();
  const size = Math.min(width - 70, 360);
  const [rewards, setRewards] = useState<RewardsState | null>(null);
  const [error, setError] = useState("");
  const [spinning, setSpinning] = useState(false);
  const [won, setWon] = useState<Won | null>(null);
  const [angle] = useState(() => new Animated.Value(0));
  const [at, setAt] = useState(0);
  useEffect(() => {
    loadRewards().then((r) => (r.ok ? setRewards(r) : setError(r.error)));
  }, []);

  const go = async () => {
    if (spinning) return;
    setError("");
    setSpinning(true);
    buzz.tap();
    const res = await spinWheel();
    if (!res.ok) { setSpinning(false); return setError(res.error); }
    // Land the winning pocket under the frame at the top: five full turns, then ease out.
    const land = at - (at % 360) + 360 * 5 + ((360 - res.index * SLICE) % 360);
    const DURATION = 4200;
    play("spin");
    // A tick each time a pocket edge passes the pointer. With an ease-out (cubic) the wheel is at
    // at + (land - at) * (1 - (1 - t)^3), so the edge at angle a passes at t = 1 - cbrt(1 - (a - at) / (land - at)).
    const ticks: ReturnType<typeof setTimeout>[] = [];
    let last = -1;
    for (let a = Math.ceil(at / SLICE) * SLICE + SLICE / 2; a < land; a += SLICE) {
      const ms = DURATION * (1 - Math.cbrt(1 - (a - at) / (land - at)));
      if (ms - last < 45) continue;
      last = ms;
      ticks.push(setTimeout(() => play("tick"), ms));
    }
    Animated.timing(angle, { toValue: land, duration: DURATION, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => {
      ticks.forEach(clearTimeout);
      setAt(land);
      setRewards(res.rewards);
      setSpinning(false);
      buzz.win();
      play(res.won.type === "look" || (res.won.amount ?? 0) >= 100 ? "big-win" : "win");
      setWon(res.won);
    });
  };

  const turn = angle.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "360deg"], extrapolate: "extend" });
  const spins = rewards?.spins ?? 0;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top", "bottom"]}>
      <Backdrop tint={["#3a1fb0", "#141a6a", "#050d22"]} />
      <View style={st.top}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} hitSlop={8} accessibilityLabel="Back" style={{ padding: 6 }}><ChevronLeft size={28} color="#fff" /></Pressable>
        <Text style={st.topTitle}>Free spin</Text>
        <View style={st.pointsPill}><Image source={PRIZE_ICON.coin} style={{ width: 22, height: 22 }} /><Text style={st.pointsText}>{n(rewards?.points ?? 0)}</Text></View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18, alignItems: "center", paddingBottom: 40 }}>
        <Text style={st.spinsLeft}>{spins ? `${spins} free spin${spins === 1 ? "" : "s"}` : "No spins right now"}</Text>
        <View style={{ marginTop: 18, marginBottom: 10 }}>
          {rewards ? <Wheel size={size} pockets={rewards.wheel} turn={turn} /> : <View style={{ width: size, height: size }} />}
        </View>
        <ErrorText text={error} />
        {spins ? (
          <Button label={spinning ? "Spinning…" : "Spin"} kind="gold" busy={spinning} disabled={!rewards} onPress={go} style={{ alignSelf: "stretch" }} />
        ) : (
          <Panel style={{ padding: 14, alignSelf: "stretch" }}>
            <Text style={st.how}>Check in every day. Every 7th day in a row gives you a free spin, and so does day 30.</Text>
          </Panel>
        )}
        <Panel dark style={{ padding: 14, alignSelf: "stretch", gap: 8 }}>
          <Text style={st.oddsTitle}>WHAT YOU CAN WIN</Text>
          {rewards?.wheel
            .map((p, i) => ({ ...p, i }))
            .reduce<{ label: string; chance: number; icon: RewardsState["wheel"][number]["icon"] }[]>((list, p) => {
              const same = list.find((x) => x.label === p.label);
              if (same) same.chance += p.chance; else list.push({ label: p.label, chance: p.chance, icon: p.icon });
              return list;
            }, [])
            .map((p) => (
              <View key={p.label} style={st.oddsRow}>
                <Image source={PRIZE_ICON[p.icon]} style={{ width: 26, height: 26 }} contentFit="contain" />
                <Text style={st.oddsLabel}>{p.label}</Text>
                <Text style={st.oddsChance}>{p.chance}%</Text>
              </View>
            ))}
          <Text style={st.fine}>Spins are free. They come from checking in, and you can&apos;t buy them.</Text>
        </Panel>
      </ScrollView>

      <Modal visible={Boolean(won)} transparent animationType="fade" onRequestClose={() => setWon(null)}>
        <View style={st.prizeBack}>
          <Confetti />
          <View style={{ alignItems: "center", justifyContent: "center", height: 220 }}>
            <Rays size={380} />
            <PopIn from={0.3}>
              {won?.look ? (
                <LookSwatch look={won.look} size={140} />
              ) : (
                <Image source={won ? PRIZE_ICON[won.type === "points" ? (won.amount && won.amount >= 250 ? "gem" : won.amount && won.amount >= 100 ? "star" : "coin") : won.type] : PRIZE_ICON.coin} style={{ width: 150, height: 150 }} contentFit="contain" />
              )}
            </PopIn>
          </View>
          <PopIn delay={150} from={0.4}><BigTitle size={48}>YOU WON!</BigTitle></PopIn>
          <Text style={st.prizeLabel}>{won?.label}</Text>
          <Text style={st.prizeSub}>
            {won?.type === "boost" ? "Use it from Rewards: your card shows first to other players for an hour."
              : won?.type === "shield" ? "It saves your streak if you miss a day (after your grace day)."
              : won?.type === "look" ? "Wear it from Rewards. Everyone sees it on your card."
              : "Points add up as you check in."}
          </Text>
          <View style={{ alignSelf: "stretch", gap: 10, marginTop: 18 }}>
            {won?.look ? (
              <Button label="Wear it" kind="gold" onPress={async () => {
                const look = won.look!;
                const r = await equipLook(look.kind, look.id);
                if (r.ok) setRewards(r.rewards);
                setWon(null);
              }} />
            ) : null}
            <Button label={won?.look ? "Later" : "Nice"} kind={won?.look ? "ghost" : "gold"} onPress={() => setWon(null)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  top: { height: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10 },
  topTitle: { fontFamily: font.bold, fontSize: 17, color: "#fff" },
  pointsPill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 34, borderRadius: 999, backgroundColor: "rgba(4,8,30,0.55)" },
  pointsText: { fontFamily: font.heading, fontSize: 16, color: color.gold },
  spinsLeft: { fontFamily: font.display, fontSize: 26, color: "#fff", textShadowColor: "rgba(0,0,20,0.6)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 1 },
  pocketText: { fontFamily: font.heading, color: "#fff", textAlign: "center", lineHeight: 13, textShadowColor: "rgba(0,0,30,0.8)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1 },
  how: { fontFamily: font.medium, fontSize: 14.5, lineHeight: 21, color: "#fff", textAlign: "center" },
  oddsTitle: { fontFamily: font.bold, fontSize: 12.5, letterSpacing: 1, color: color.muted },
  oddsRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  oddsLabel: { flex: 1, fontFamily: font.bold, fontSize: 15, color: "#fff" },
  oddsChance: { fontFamily: font.heading, fontSize: 15, color: color.gold },
  fine: { fontFamily: font.body, fontSize: 12.5, color: color.muted, marginTop: 4 },
  prizeBack: { flex: 1, backgroundColor: "rgba(4,6,24,0.92)", alignItems: "center", justifyContent: "center", padding: 24 },
  prizeLabel: { fontFamily: font.display, fontSize: 28, color: "#fff", textAlign: "center", marginTop: 8 },
  prizeSub: { fontFamily: font.body, fontSize: 15, lineHeight: 22, color: color.soft, textAlign: "center", marginTop: 6, maxWidth: 320 },
});
