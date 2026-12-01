// The loading screen: the R logo with slow light rays behind it, the name in big lettering, "Let's Run It!",
// a filling progress bar and a quick tip. Shown while the app checks who's signed in.
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Constants from "expo-constants";
import { Backdrop, BigTitle, PopIn, Rays } from "./fx";
import { LOGO } from "./ui";
import { color, font, gloss } from "@/theme";

const TIPS = [
  "Check in every day to keep your streak going.",
  "Connect Xbox or Steam to start your KOBA Score.",
  "Swipe right on players you'd run with.",
  "Post a squad when you need players for wipe.",
  "Add a photo and bio so players know who you are.",
];

/** `done` fills the bar to 100% and then calls `onFinished`. */
export function Loading({ done, onFinished }: { done: boolean; onFinished?: () => void }) {
  const [fill] = useState(() => new Animated.Value(0));
  const [float] = useState(() => new Animated.Value(0));
  const [pct, setPct] = useState(0);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  useEffect(() => {
    const id = fill.addListener(({ value }) => setPct(Math.round(value)));
    return () => fill.removeListener(id);
  }, [fill]);
  // Fill most of the way on its own; the last part waits until loading is really done.
  useEffect(() => {
    Animated.timing(fill, { toValue: 85, duration: 1400, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(float, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(float, { toValue: 0, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [fill, float]);
  useEffect(() => {
    if (!done) return;
    Animated.timing(fill, { toValue: 100, duration: 350, delay: 500, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(({ finished }) => finished && onFinished?.());
  }, [done, fill, onFinished]);
  const width = fill.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] });
  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <Backdrop colors={["#1b2d7a", "#0b1250", "#070a18"]} />
      <SafeAreaView style={{ flex: 1, padding: 24 }}>
        <Text style={st.version}>v{Constants.expoConfig?.version ?? "1.0.0"}</Text>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 18 }}>
          <View style={{ width: 280, height: 240, alignItems: "center", justifyContent: "center" }}>
            <Rays size={420} tint="rgba(255,197,49,0.13)" />
            <PopIn from={0.3}>
              <Animated.View style={{ transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }}>
                <Image source={LOGO} style={{ width: 210, height: 210 }} contentFit="contain" />
              </Animated.View>
            </PopIn>
          </View>
          <PopIn delay={250} from={0.4}>
            <BigTitle size={52}>KOBA RIVALS</BigTitle>
          </PopIn>
          <PopIn delay={450} from={0.8}>
            <Text style={st.tagline}>Let&apos;s Run It!</Text>
          </PopIn>
        </View>
        <View style={{ gap: 12, paddingBottom: 8 }}>
          <View style={st.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
            <Animated.View style={[st.fill, { width }]}>
              <LinearGradient colors={gloss.gold} style={StyleSheet.absoluteFill} />
              <View style={st.fillShine} />
            </Animated.View>
            <Text style={st.pct}>{pct}%</Text>
          </View>
          <Text style={st.tip}>{tip}</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const st = StyleSheet.create({
  version: { alignSelf: "flex-end", fontFamily: font.display, fontSize: 15, color: "rgba(255,255,255,0.7)" },
  tagline: { fontFamily: font.heading, fontSize: 20, color: "#fff", letterSpacing: 1, textShadowColor: "rgba(0,0,0,0.5)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  track: { height: 30, borderRadius: 999, backgroundColor: "#050817", borderWidth: 2.5, borderColor: "#24326e", overflow: "hidden", justifyContent: "center" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 999, overflow: "hidden" },
  fillShine: { position: "absolute", top: 2, left: 8, right: 8, height: "35%", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.35)" },
  pct: { textAlign: "center", fontFamily: font.display, fontSize: 17, color: "#fff", textShadowColor: "rgba(0,0,0,0.7)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  tip: { textAlign: "center", fontFamily: font.medium, fontSize: 14, color: color.soft },
});
