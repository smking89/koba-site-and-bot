// The daily check-in: a week of day tiles, today's Claim button, and the badge when a milestone is reached.
import { useEffect, useState } from "react";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Button, Panel } from "@/components/ui";
import { STREAK_ART } from "@/components/cards";
import { checkInToday, loadStreak, MILESTONE_NAME, type StreakState } from "@/lib/streak";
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
  };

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
      <LinearGradient colors={["#14215a", "#070a18"]} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, padding: 20, gap: 18, justifyContent: "center" }}>
        <View style={{ alignItems: "center", gap: 6 }}>
          <Image source={STREAK_ART(Math.max(1, streak?.current ?? 1))} style={{ width: 120, height: 120 }} contentFit="contain" />
          <Text style={st.title}>{reached ? `${MILESTONE_NAME[reached]}!` : claimedToday ? `${streak?.current}-day streak` : "Daily check-in"}</Text>
          <Text style={st.sub}>
            {reached
              ? `You checked in ${reached} days in a row. Your new badge adds to your KOBA Score.`
              : claimedToday
                ? `Come back tomorrow to keep it going.${streak?.nextMilestone ? ` ${streak.nextMilestone - (streak.current ?? 0)} more day${streak.nextMilestone - (streak.current ?? 0) === 1 ? "" : "s"} to the ${MILESTONE_NAME[streak.nextMilestone]}.` : ""}`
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

const st = StyleSheet.create({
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
