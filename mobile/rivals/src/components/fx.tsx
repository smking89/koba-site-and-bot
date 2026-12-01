// The "big moment" pieces: outlined title text, confetti, the patterned background, numbers that count up,
// things that pop in, and a short phone buzz. Used for matches, check-ins, badges and the loading screen.
import { useEffect, useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { Animated, Easing, Image as RNImage, Platform, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import RawMaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { color, font } from "@/theme";

/** A short buzz. Phones only; does nothing on the web or if the phone has buzzing turned off. */
export const buzz = {
  tap: () => { if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); },
  win: () => { if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); },
};

// The package's class type predates React 19's JSX types; it works the same.
const MaskedView = RawMaskedView as unknown as ComponentType<{ maskElement: ReactElement; children: ReactNode }>;

const OUTLINE: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/**
 * Big title lettering for wins: chunky font, thick dark outline, gold-to-orange fill and a drop shadow, tilted a
 * little. Only for big moments (MATCH!, DAY 3!, BADGE UNLOCKED); normal text stays plain.
 */
export function BigTitle({ children, size = 56, colors = ["#fff3a6", "#ffc531", "#ff8a00"], tilt = -4, style }: {
  children: string;
  size?: number;
  colors?: readonly [string, string, ...string[]];
  tilt?: number;
  style?: ViewStyle;
}) {
  const stroke = Math.max(3, Math.round(size / 14));
  const text: TextStyle = { fontFamily: font.display, fontSize: size, lineHeight: size * 1.15, textAlign: "center", paddingHorizontal: stroke + 2 };
  return (
    <View style={[{ transform: [{ rotate: `${tilt}deg` }], alignSelf: "center" }, style]} accessibilityRole="header" accessibilityLabel={children}>
      {/* Shadow, then the outline (the same word drawn in dark around the edge), then the gradient fill on top. */}
      <Text style={[text, { position: "absolute", left: 0, right: 0, top: stroke * 1.6, color: "rgba(0,0,0,0.45)" }]} importantForAccessibility="no">{children}</Text>
      {OUTLINE.map(([x, y]) => (
        <Text key={`${x}${y}`} style={[text, { position: "absolute", left: x * stroke, right: -x * stroke, top: y * stroke, color: "#1a0d2e" }]} importantForAccessibility="no">{children}</Text>
      ))}
      {Platform.OS === "web" ? (
        // The browser preview has no masking; a solid fill stands in for the gradient there.
        <Text style={[text, { color: colors[1] }]}>{children}</Text>
      ) : (
        <MaskedView maskElement={<Text style={[text, { color: "#000" }]}>{children}</Text>}>
          <LinearGradient colors={colors} start={{ x: 0, y: 0.1 }} end={{ x: 0, y: 0.95 }}>
            <Text style={[text, { opacity: 0 }]}>{children}</Text>
          </LinearGradient>
        </MaskedView>
      )}
    </View>
  );
}

const CONFETTI = [color.red, color.gold, color.blue, color.green, "#ffffff", "#ff8a00"];

/** Confetti that falls once across the whole screen. Sits on top but never catches taps. */
export function Confetti({ count = 46, run = true }: { count?: number; run?: boolean }) {
  const { width, height } = useWindowDimensions();
  // Made once when the confetti appears (random spots, sizes and spins).
  const [pieces] = useState(
    () => Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      delay: Math.random() * 500,
      fall: 1700 + Math.random() * 1400,
      drift: (Math.random() - 0.5) * 120,
      spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
      w: 8 + Math.random() * 8,
      h: 10 + Math.random() * 10,
      tint: CONFETTI[i % CONFETTI.length],
      v: new Animated.Value(0),
    })),
  );
  useEffect(() => {
    if (!run) return;
    const all = Animated.parallel(pieces.map((p) => Animated.timing(p.v, { toValue: 1, duration: p.fall, delay: p.delay, easing: Easing.in(Easing.quad), useNativeDriver: true })));
    all.start();
    return () => all.stop();
  }, [pieces, run]);
  if (!run) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            left: p.x,
            top: -30,
            width: p.w,
            height: p.h,
            borderRadius: 2,
            backgroundColor: p.tint,
            opacity: p.v.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, height + 60] }) },
              { translateX: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
              { rotate: p.v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${p.spin}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

const BACKGROUND = require("../../assets/bg.jpg");

/**
 * The app's background: a deep navy with a soft blue glow in the middle and a fine texture. `tint` lays a faint
 * colour over it for special screens (the purple reward screen).
 */
export function Backdrop({ tint, style }: { tint?: readonly [string, string, ...string[]]; style?: ViewStyle }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#050d22" }, style]}>
      <RNImage source={BACKGROUND} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} />
      {tint ? <LinearGradient colors={tint} style={[StyleSheet.absoluteFill, { opacity: 0.4 }]} /> : null}
    </View>
  );
}

/** A number that counts up from `from` to `to` instead of just appearing. */
export function CountUp({ to, from = 0, duration = 900, delay = 0, prefix = "", style, format = String }: { to: number; from?: number; duration?: number; delay?: number; prefix?: string; style?: StyleProp<TextStyle>; format?: (value: number) => string }) {
  const [value, setValue] = useState(from);
  useEffect(() => {
    let frame = 0;
    const start = Date.now() + delay;
    const step = () => {
      const t = Math.min(1, Math.max(0, (Date.now() - start) / duration));
      setValue(Math.round(from + (to - from) * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to, from, duration, delay]);
  return <Text style={style}>{prefix}{format(value)}</Text>;
}

/** Pops its children in with a small bounce (grows from a bit smaller and fades in). */
export function PopIn({ children, delay = 0, from = 0.6, style }: { children: ReactNode; delay?: number; from?: number; style?: ViewStyle | ViewStyle[] }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.sequence([Animated.delay(delay), Animated.spring(v, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true })]);
    a.start();
    return () => a.stop();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [from, 1] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** Slow light rays turning behind a reward, like a spotlight. */
export function Rays({ size = 320, tint = "rgba(255,197,49,0.16)" }: { size?: number; tint?: string }) {
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 14000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [spin]);
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", width: size, height: size, alignItems: "center", justifyContent: "center", transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
      {Array.from({ length: 8 }, (_, i) => (
        <View key={i} style={{ position: "absolute", width: size * 0.13, height: size, transform: [{ rotate: `${i * 22.5}deg` }] }}>
          <LinearGradient colors={["transparent", tint, "transparent"]} style={{ flex: 1, borderRadius: size }} />
        </View>
      ))}
    </Animated.View>
  );
}
