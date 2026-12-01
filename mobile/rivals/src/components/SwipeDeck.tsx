// One card at a time: drag right (or tap ✓) for yes, drag left (or tap ✕) for no.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Check, X } from "lucide-react-native";
import { PopIn } from "./fx";
import { LinearGradient } from "expo-linear-gradient";
import { color, font, gloss } from "@/theme";

const THRESHOLD = 110;

export function SwipeDeck<T>({ entries, keyOf, render, onDecide, yesLabel, noLabel, empty }: {
  entries: T[];
  keyOf: (entry: T) => string;
  render: (entry: T) => ReactNode;
  onDecide: (entry: T, yes: boolean) => void;
  yesLabel: string;
  noLabel: string;
  empty: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const [pos] = useState(() => new Animated.ValueXY());
  const [busy, setBusy] = useState(false);
  const top = entries[0];

  const decide = (yes: boolean) => {
    if (top === undefined || busy) return;
    setBusy(true);
    Animated.timing(pos, { toValue: { x: (yes ? 1 : -1) * width * 1.4, y: 40 }, duration: 260, useNativeDriver: true }).start(() => {
      onDecide(top, yes);
      pos.setValue({ x: 0, y: 0 });
      setBusy(false);
    });
  };
  // The drag handlers live as long as the deck; they call the latest decide().
  const decideRef = useRef(decide);
  useEffect(() => {
    decideRef.current = decide;
  });

  // The ref is only read inside the touch handlers, never while drawing.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      // Only take the gesture when the finger moves sideways, so the page can still scroll.
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_e, g) => pos.setValue({ x: g.dx, y: g.dy * 0.25 }),
      onPanResponderRelease: (_e, g) => {
        if (g.dx > THRESHOLD) decideRef.current(true);
        else if (g.dx < -THRESHOLD) decideRef.current(false);
        else Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: true, friction: 6 }).start();
      },
      onPanResponderTerminate: () => Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start(),
    }),
  );

  if (top === undefined) return <>{empty}</>;
  const rotate = pos.x.interpolate({ inputRange: [-width, 0, width], outputRange: ["-14deg", "0deg", "14deg"] });
  const yesOpacity = pos.x.interpolate({ inputRange: [0, THRESHOLD], outputRange: [0, 1], extrapolate: "clamp" });
  const noOpacity = pos.x.interpolate({ inputRange: [-THRESHOLD, 0], outputRange: [1, 0], extrapolate: "clamp" });
  const next = entries[1];

  return (
    <View>
      <View>
        {next !== undefined ? (
          <View style={[StyleSheet.absoluteFill, { transform: [{ scale: 0.96 }], opacity: 0.6 }]} pointerEvents="none">{render(next)}</View>
        ) : null}
        <Animated.View key={keyOf(top)} {...pan.panHandlers} style={{ transform: [{ translateX: pos.x }, { translateY: pos.y }, { rotate }] }}>
          <PopIn from={0.94}>{render(top)}</PopIn>
          <Animated.Text style={[styles.stamp, styles.yes, { opacity: yesOpacity }]}>{yesLabel}</Animated.Text>
          <Animated.Text style={[styles.stamp, styles.no, { opacity: noOpacity }]}>{noLabel}</Animated.Text>
        </Animated.View>
      </View>
      <View style={styles.actions}>
        <Pressable style={styles.round} onPress={() => decide(false)} accessibilityLabel={noLabel}>
          <LinearGradient colors={gloss.red} style={[StyleSheet.absoluteFill, { borderRadius: 40 }]} />
          <View style={styles.roundShine} pointerEvents="none" />
          <View style={styles.roundIcon}><X size={34} color="#fff" strokeWidth={3} /></View>
        </Pressable>
        <Pressable style={styles.round} onPress={() => decide(true)} accessibilityLabel={yesLabel}>
          <LinearGradient colors={gloss.green} style={[StyleSheet.absoluteFill, { borderRadius: 40 }]} />
          <View style={styles.roundShine} pointerEvents="none" />
          <View style={styles.roundIcon}><Check size={34} color="#fff" strokeWidth={3} /></View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", justifyContent: "center", gap: 28, marginTop: 18 },
  round: { width: 74, height: 74, borderRadius: 40, borderWidth: 3, borderColor: "#0c1450", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  // Above the gradient (on the web, positioned layers paint over plain ones).
  roundIcon: { position: "relative", zIndex: 1 },
  roundShine: { position: "absolute", top: 5, left: 12, right: 12, height: "36%", borderRadius: 40, backgroundColor: "rgba(255,255,255,0.3)" },
  stamp: { position: "absolute", top: 24, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 3, borderRadius: 8, fontFamily: font.heading, fontSize: 26, letterSpacing: 2 },
  yes: { left: 20, color: color.green, borderColor: color.green, transform: [{ rotate: "-12deg" }] },
  no: { right: 20, color: color.red, borderColor: color.red, transform: [{ rotate: "12deg" }] },
});

export function EmptyDeck({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: "center", paddingVertical: 60, paddingHorizontal: 24, gap: 6 }}>
      <Text style={{ fontFamily: font.heading, fontSize: 18, color: "#fff" }}>{title}</Text>
      <Text style={{ fontFamily: font.body, fontSize: 14, color: color.muted, textAlign: "center" }}>{text}</Text>
      {action}
    </View>
  );
}
