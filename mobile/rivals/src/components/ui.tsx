// Small building blocks shared by every screen.
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { color, font, gloss } from "@/theme";

export function Title({ children, size = 26 }: { children: ReactNode; size?: number }) {
  return <Text style={{ fontFamily: font.heading, fontSize: size, color: color.text, lineHeight: size * 1.1 }}>{children}</Text>;
}

export function Body({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[{ fontFamily: font.body, fontSize: 15, lineHeight: 22, color: muted ? color.muted : color.soft }, style]}>{children}</Text>;
}

type ButtonKind = "red" | "white" | "ghost" | "blue" | "green" | "gold";
const BUTTON_GLOSS: Record<ButtonKind, readonly [string, string]> = { red: gloss.red, white: gloss.blue, blue: gloss.blue, green: gloss.green, gold: gloss.gold, ghost: gloss.panelDark };

/** A glossy pill button: gradient body, dark outline, a light shine across the top. */
export function Button({ label, onPress, kind = "red", busy, disabled, style }: { label: string; onPress: () => void; kind?: ButtonKind; busy?: boolean; disabled?: boolean; style?: ViewStyle }) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [styles.button, off && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.97 }] }, style]}
    >
      <LinearGradient colors={off ? gloss.grey : BUTTON_GLOSS[kind]} style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} />
      <View style={styles.shine} pointerEvents="none" />
      <View style={{ position: "relative", zIndex: 1 }}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{label}</Text>}</View>
    </Pressable>
  );
}

/** The kit's panel: a blue gradient card. `highlight` gives it the gold rim (your card, the streak card). */
export function Panel({ children, style, dark, highlight }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; dark?: boolean; highlight?: boolean }) {
  return (
    <View style={[styles.panel, highlight && styles.panelGold, style]}>
      <LinearGradient colors={dark ? gloss.panelDark : gloss.panel} style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} />
      {children}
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
  if (src) return <Image source={src} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" transition={200} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color.surface2, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: size * 0.34, height: size * 0.34, borderRadius: size, backgroundColor: color.faint, marginBottom: size * 0.04 }} />
      <View style={{ width: size * 0.56, height: size * 0.2, borderTopLeftRadius: size, borderTopRightRadius: size, backgroundColor: color.faint }} />
    </View>
  );
}

export const LOGO = require("../../assets/koba-mark.png");

export const styles = StyleSheet.create({
  button: { minHeight: 54, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, borderWidth: 2.5, borderColor: "#0c1450", overflow: "hidden" },
  shine: { position: "absolute", top: 3, left: 14, right: 14, height: "38%", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.28)" },
  buttonText: { color: "#fff", fontFamily: font.heading, fontSize: 17, letterSpacing: 0.4, textShadowColor: "rgba(10,16,60,0.7)", textShadowOffset: { width: 0, height: 1.5 }, textShadowRadius: 2 },
  panel: { borderRadius: 20, borderWidth: 1, borderColor: "rgba(120,150,255,0.25)", overflow: "hidden" },
  panelGold: { borderWidth: 2.5, borderColor: color.gold },
  label: { color: color.soft, fontFamily: font.medium, fontSize: 13 },
  hint: { color: color.faint, fontFamily: font.body, fontSize: 12, lineHeight: 17 },
  input: { height: 50, borderRadius: 14, paddingHorizontal: 14, backgroundColor: "#0c1230", borderWidth: 1.5, borderColor: color.border, color: "#fff", fontFamily: font.body, fontSize: 16 },
});
