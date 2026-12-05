// The daily check-in: a week of day tiles, today's Claim button, and the badge when a milestone is reached.
import { useEffect, useState, type ReactNode } from "react";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Button, Panel } from "@/components/ui";
import { Backdrop, BigTitle, Confetti, CountUp, PopIn, Rays, buzz } from "@/components/fx";
import { STREAK_ART, STREAK_ICON } from "@/components/cards";
import { checkInToday, loadStreak, MILESTONE_NAME, type CheckInReward, type StreakState } from "@/lib/streak";
import { n, type PrizeIcon as PrizeIconName } from "@/lib/rewards";
import { PrizeIcon } from "@/components/RouletteWheel";
import { play } from "@/lib/sound";
import { color, font, gloss } from "@/theme";

const TILE = {
  claimed: require("../../assets/kit/tile-claimed.png"),
  today: require("../../assets/kit/tile-today.png"),
  locked: require("../../assets/kit/tile-locked.png"),
  final: require("../../assets/kit/tile-final.png"),
  grace: require("../../assets/kit/tile-grace.png"),
};

export default function CheckIn() {
  const [streak, setStreak] = useState<StreakState | null>(null);
  const [busy, setBusy] = useState(false);
  const [reached, setReached] = useState<number | null>(null);
  /** Set right after a successful claim: shows the reward screen. */
  const [won, setWon] = useState<{ day: number; reached: number | null; usedGrace: boolean; usedShields: number; reward: CheckInReward | null } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    loadStreak().then((res) => (res.ok ? setStreak(res) : setError(res.error)));
  }, []);

  const claim = async () => {
    setBusy(true);
    const res = await checkInToday();
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setStreak(res);
    if (res.reached) setReached(res.reached);
    buzz.win();
    play(res.reached ? "big-win" : "claim");
    setTimeout(() => play("streak"), 350);
    setWon({ day: res.current, reached: res.reached, usedGrace: res.usedGrace, usedShields: res.usedShields ?? 0, reward: res.reward });
  };
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));
  if (won) return <Reward {...won} onDone={leave} />;

  // Seven tiles for the current week of the streak: days already claimed, today, and the days still to come.
  const claimedToday = streak?.checkedInToday ?? false;
  const done = streak ? (claimedToday ? streak.current : streak.current) : 0;
  const weekStart = Math.floor(Math.max(0, claimedToday ? done - 1 : done) / 7) * 7;
  const tiles = Array.from({ length: 7 }, (_, i) => {
    const day = weekStart + i + 1;
    const state = day <= done ? "claimed" : day === done + 1 && !claimedToday ? (streak?.usingGraceToday ? "grace" : "today") : i === 6 ? "final" : "locked";
    return { day, state: state as keyof typeof TILE };
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }}>
      <Backdrop />
      <View style={{ flex: 1, padding: 20, gap: 18, justifyContent: "center" }}>
        <View style={{ alignItems: "center", gap: 6 }}>
          <Image source={STREAK_ICON} style={{ width: 120, height: 120 }} contentFit="contain" />
          <Text style={st.title}>{reached ? `${MILESTONE_NAME[reached]}!` : claimedToday ? `${streak?.current}-day streak` : "Daily check-in"}</Text>
          <Text style={st.sub}>
            {reached
              ? `You checked in ${reached} days in a row. Your new badge adds to your KOBA Score.`
              : claimedToday
                ? `Come back tomorrow to keep it going.${streak?.nextMilestone ? ` ${streak.nextMilestone - (streak.current ?? 0)} more day${streak.nextMilestone - (streak.current ?? 0) === 1 ? "" : "s"} to the ${MILESTONE_NAME[streak.nextMilestone]}.` : ""}`
                : streak?.shieldsNeededToday
                  ? `You missed ${streak.shieldsNeededToday + (streak.usingGraceToday ? 1 : 0)} day${streak.shieldsNeededToday + (streak.usingGraceToday ? 1 : 0) === 1 ? "" : "s"}, but ${streak.usingGraceToday ? "your grace day and " : ""}${streak.shieldsNeededToday} streak shield${streak.shieldsNeededToday === 1 ? "" : "s"} save your streak. Check in now.`
                : streak?.usingGraceToday
                  ? "You missed yesterday, but your grace day saves your streak. Check in now."
                  : "Check in every day to build your streak and earn streak badges."}
          </Text>
        </View>

        <Panel highlight style={{ padding: 12 }}>
          <View style={st.tiles}>
            {tiles.map((t) => (
              <View key={t.day} style={st.tile}>
                <Image source={TILE[t.state]} style={st.tileArt} contentFit="contain" />
                <Text style={[st.tileDay, t.state === "claimed" && { color: color.green }, t.state === "today" && { color: color.gold }]}>Day {t.day}</Text>
              </View>
            ))}
          </View>
          <View style={st.barTrack}>
            <LinearGradient colors={gloss.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[st.barFill, { width: `${Math.min(100, ((done - weekStart) / 7) * 100)}%` }]} />
          </View>
          <Text style={st.longest}>Longest streak: {streak?.longest ?? 0} {streak?.longest === 1 ? "day" : "days"}</Text>
        </Panel>

        {error ? <Text style={{ color: "#ff8fa0", textAlign: "center", fontFamily: font.medium }}>{error}</Text> : null}
        {claimedToday || reached ? (
          <Button label="Let's Run It" kind="blue" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} />
        ) : (
          <>
            <Button label={`Claim day ${tiles.find((t) => t.state === "today")?.day ?? 1}`} kind="green" busy={busy} disabled={!streak} onPress={claim} />
            <Text style={st.later} onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}>Later</Text>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

/** KOBA Score points for each streak badge (its badge tier: 3 days = tier 1 … 30 days = tier 4). */
/** KOBA Score's own icon (a gold star). */
const SCORE_ICON = require("../../assets/kit/icon-star.png");

const STREAK_POINTS: Record<number, number> = { 3: 20, 7: 40, 14: 80, 30: 150 };

/** The results screen after claiming: big DAY N!, what you got (one row each, numbers counting up), confetti. */
function Reward({ day, reached, usedGrace, usedShields, reward, onDone }: { day: number; reached: number | null; usedGrace: boolean; usedShields: number; reward: CheckInReward | null; onDone: () => void }) {
  const rows: { key: string; art: number | PrizeIconName; label: string; value: ReactNode }[] = [
    { key: "in", art: TILE.claimed, label: `Day ${day} check-in`, value: <Text style={st.rowValue}>Done</Text> },
    { key: "streak", art: STREAK_ICON, label: "Streak", value: <CountUp from={Math.max(0, day - 1)} to={day} delay={700} style={st.rowValue} /> },
  ];
  if (usedGrace) rows.push({ key: "grace", art: TILE.grace, label: "Grace day saved your streak", value: <Text style={st.rowValue}>Saved</Text> });
  if (usedShields) rows.push({ key: "shield", art: "shield", label: `Streak shield${usedShields === 1 ? "" : "s"} used`, value: <Text style={st.rowValue}>{usedShields}</Text> });
  if (reward) rows.push({ key: "points", art: "coin", label: "KOBA Points", value: <CountUp prefix="+" to={reward.points + reward.bonus} format={n} delay={900} style={[st.rowValue, { color: color.gold }]} /> });
  if (reward?.spin) rows.push({ key: "spin", art: "star", label: "Free spin", value: <Text style={[st.rowValue, { color: color.gold }]}>+1</Text> });
  if (reached) {
    rows.push({ key: "badge", art: STREAK_ART(reached), label: `${MILESTONE_NAME[reached]} badge`, value: <Text style={[st.rowValue, { color: color.gold }]}>New</Text> });
    rows.push({ key: "score", art: SCORE_ICON, label: "KOBA Score", value: <CountUp prefix="+" to={STREAK_POINTS[reached] ?? 0} delay={1200} style={[st.rowValue, { color: color.gold }]} /> });
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }}>
      <Backdrop tint={["#5a2ad0", "#1a0d5c", "#050d22"]} />
      <Confetti />
      <View style={{ flex: 1, padding: 20, gap: 14, justifyContent: "center" }}>
        <View style={{ alignItems: "center", justifyContent: "center", height: 170 }}>
          <Rays size={340} />
          <PopIn from={0.3}>
            <Image source={reached ? STREAK_ART(reached) : STREAK_ICON} style={{ width: 150, height: 150 }} contentFit="contain" />
          </PopIn>
        </View>
        <PopIn delay={200} from={0.4}>
          <BigTitle size={62}>{reached ? "BADGE UNLOCKED!" : `DAY ${day}!`}</BigTitle>
        </PopIn>
        <Text style={st.sub}>{reached ? `${reached} days in a row. Your new badge adds to your KOBA Score.` : "Come back tomorrow to keep it going."}</Text>
        <View style={{ gap: 10, marginTop: 6 }}>
          {rows.map((row, i) => (
            <PopIn key={row.key} delay={450 + i * 160} from={0.85}>
              <View style={st.row}>
                <LinearGradient colors={["#2f6bff", "#1a3fae"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />
                <View style={st.rowShine} />
                {typeof row.art === "string" ? <PrizeIcon name={row.art} size={44} /> : <Image source={row.art} style={st.rowArt} contentFit="contain" />}
                <Text style={st.rowLabel}>{row.label}</Text>
                {row.value}
              </View>
            </PopIn>
          ))}
        </View>
        <PopIn delay={450 + rows.length * 160 + 200} from={0.9} style={{ marginTop: 10 }}>
          {reward?.spin ? (
            <View style={{ gap: 10 }}>
              <Button label="Spin the wheel" kind="gold" onPress={() => router.replace("/spin")} />
              <Button label="Later" kind="ghost" onPress={onDone} />
            </View>
          ) : (
            <Button label="Let's Run It" kind="gold" onPress={onDone} />
          )}
        </PopIn>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 2, borderColor: "#0a1240", overflow: "hidden" },
  rowShine: { position: "absolute", top: 0, left: 0, right: 0, height: "45%", backgroundColor: "rgba(255,255,255,0.10)" },
  rowArt: { width: 44, height: 44 },
  rowLabel: { flex: 1, fontFamily: font.display, fontSize: 18, color: "#fff", textShadowColor: "rgba(0,0,20,0.6)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 1 },
  rowValue: { fontFamily: font.display, fontSize: 24, color: "#fff", textShadowColor: "rgba(0,0,20,0.6)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 1 },
  title: { fontFamily: font.heading, fontSize: 30, color: "#fff", textAlign: "center", textShadowColor: "rgba(10,16,60,0.8)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 3 },
  sub: { fontFamily: font.body, fontSize: 15, lineHeight: 22, color: color.soft, textAlign: "center", maxWidth: 320 },
  tiles: { flexDirection: "row", justifyContent: "space-between" },
  tile: { width: "13.5%", alignItems: "center", gap: 2 },
  tileArt: { width: "100%", aspectRatio: 0.75 },
  tileDay: { fontFamily: font.bold, fontSize: 11, color: color.muted },
  barTrack: { height: 12, marginTop: 12, borderRadius: 999, backgroundColor: "#0c1450", overflow: "hidden", borderWidth: 1.5, borderColor: "#2a3a9a" },
  barFill: { height: "100%", borderRadius: 999 },
  longest: { marginTop: 8, textAlign: "center", fontFamily: font.medium, fontSize: 13, color: color.soft },
  later: { textAlign: "center", fontFamily: font.bold, fontSize: 15, color: color.muted, paddingVertical: 6 },
});
