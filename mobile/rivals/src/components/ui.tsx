// Small building blocks shared by every screen.
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { color, font, gloss } from "@/theme";
import { siteUrl } from "@/lib/api";
import { buzz } from "./fx";

export function Title({ children, size = 26 }: { children: ReactNode; size?: number }) {
  return <Text style={{ fontFamily: font.heading, fontSize: size, color: color.text, lineHeight: size * 1.1 }}>{children}</Text>;
}

export function Body({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[{ fontFamily: font.body, fontSize: 15, lineHeight: 22, color: muted ? color.muted : color.soft }, style]}>{children}</Text>;
}

type ButtonKind = "red" | "white" | "ghost" | "blue" | "green" | "gold";
/** Coloured buttons: gradient, soft shine, and a darker base underneath that the button presses into. */
const BUTTON: Record<Exclude<ButtonKind, "ghost" | "white">, { colors: readonly [string, string]; base: string }> = {
  red: { colors: gloss.red, base: "#8f0600" },
  blue: { colors: gloss.blue, base: "#163f8f" },
  green: { colors: gloss.green, base: "#0d6b3a" },
  gold: { colors: gloss.gold, base: "#9a6200" },
};

/**
 * Buttons come in two weights: a coloured main button (one per screen: red, or green for "join / claim"), and a flat
 * dark second button ("ghost"; "white" means the same) for everything else. Both sit on a base and press into it.
 */
export function Button({ label, onPress, kind = "red", busy, disabled, style }: { label: string; onPress: () => void; kind?: ButtonKind; busy?: boolean; disabled?: boolean; style?: ViewStyle }) {
  const off = disabled || busy;
  const flat = kind === "ghost" || kind === "white";
  const look = flat ? null : BUTTON[kind as keyof typeof BUTTON];
  // Pressing squashes the button a little; letting go springs it back with a small bounce.
  const [squash] = useState(() => new Animated.Value(1));
  const springTo = (toValue: number) => Animated.spring(squash, { toValue, friction: toValue < 1 ? 8 : 3, tension: 300, useNativeDriver: true }).start();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      onPressIn={off ? undefined : () => springTo(0.95)}
      onPressOut={off ? undefined : () => springTo(1)}
      onPress={off ? undefined : () => { buzz.tap(); onPress(); }}
      style={[{ borderRadius: 999 }, off && { opacity: 0.5 }, style]}
    >
      {({ pressed }) => (
        <Animated.View style={{ transform: [{ scale: squash }] }}>
        <View style={[styles.base, { backgroundColor: flat ? "#060a1c" : off ? "#3a4058" : look!.base }]}>
          <View style={[styles.button, flat && styles.flat, { transform: [{ translateY: pressed && !off ? 3 : 0 }] }]}>
            {flat ? null : <LinearGradient colors={off ? gloss.grey : look!.colors} style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} />}
            {flat ? null : <View style={styles.shine} pointerEvents="none" />}
            <View style={{ position: "relative", zIndex: 1 }}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.buttonText, flat && styles.flatText, kind === "gold" && !off && styles.goldText]}>{label}</Text>}</View>
          </View>
        </View>
        </Animated.View>
      )}
    </Pressable>
  );
}

/**
 * The kit's panel: a blue gradient card that floats (soft shadow) with a light line along its top edge.
 * `highlight` gives it the gold rim, kept for rewards: your card and the streak card.
 */
export function Panel({ children, style, dark, highlight }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; dark?: boolean; highlight?: boolean }) {
  return (
    <View style={styles.float}>
      <View style={[styles.panel, highlight && styles.panelGold, style]}>
        <LinearGradient colors={dark ? gloss.panelDark : gloss.panel} style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} />
        <View style={styles.topLine} pointerEvents="none" />
        {children}
      </View>
    </View>
  );
}

export function Field({ label, hint, ...input }: { label: string; hint?: string } & TextInputProps) {
  return (
    <View style={{ gap: 7 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={color.faint} style={styles.input} {...input} />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function ErrorText({ text }: { text: string }) {
  return text ? <Text style={{ color: "#f87171", fontFamily: font.medium, fontSize: 14 }}>{text}</Text> : null;
}

/** A player's photo in a circle, or a plain silhouette. */
export function Avatar({ src, size = 64 }: { src?: string; size?: number }) {
  // Uploaded pictures come back as site paths (/uploads/…); the phone needs the full koba.games address.
  if (src) return <Image source={src.startsWith("/") ? siteUrl(src) : src} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" transition={200} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color.surface2, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: size * 0.34, height: size * 0.34, borderRadius: size, backgroundColor: color.faint, marginBottom: size * 0.04 }} />
      <View style={{ width: size * 0.56, height: size * 0.2, borderTopLeftRadius: size, borderTopRightRadius: size, backgroundColor: color.faint }} />
    </View>
  );
}

export const LOGO = require("../../assets/koba-mark.png");

export const styles = StyleSheet.create({
  base: { borderRadius: 999, paddingBottom: 4 },
  button: { minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, overflow: "hidden" },
  flat: { backgroundColor: "#141d40", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  shine: { position: "absolute", top: 3, left: 16, right: 16, height: "40%", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.15)" },
  buttonText: { color: "#fff", fontFamily: font.heading, fontSize: 17, letterSpacing: 0.3, textShadowColor: "rgba(0,0,0,0.35)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  flatText: { textShadowRadius: 0, fontSize: 16 },
  goldText: { color: "#3b1d00", textShadowColor: "rgba(255,255,255,0.4)" },
  float: { borderRadius: 20, shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  topLine: { position: "absolute", top: 0, left: 18, right: 18, height: 1, backgroundColor: "rgba(255,255,255,0.22)" },
  panel: { borderRadius: 20, borderWidth: 1, borderColor: "rgba(120,150,255,0.22)", overflow: "hidden" },
  panelGold: { borderWidth: 2.5, borderColor: color.gold },
  label: { color: color.soft, fontFamily: font.medium, fontSize: 13 },
  hint: { color: color.faint, fontFamily: font.body, fontSize: 12, lineHeight: 17 },
  input: { height: 50, borderRadius: 14, paddingHorizontal: 14, backgroundColor: "#0c1230", borderWidth: 1.5, borderColor: color.border, color: "#fff", fontFamily: font.body, fontSize: 16 },
});
