// Small building blocks shared by every screen.
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { color, font } from "@/theme";

export function Title({ children, size = 26 }: { children: ReactNode; size?: number }) {
  return <Text style={{ fontFamily: font.heading, fontSize: size, color: color.text, lineHeight: size * 1.1 }}>{children}</Text>;
}

export function Body({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[{ fontFamily: font.body, fontSize: 15, lineHeight: 22, color: muted ? color.muted : color.soft }, style]}>{children}</Text>;
}

export function Button({ label, onPress, kind = "red", busy, disabled, style }: { label: string; onPress: () => void; kind?: "red" | "white" | "ghost"; busy?: boolean; disabled?: boolean; style?: ViewStyle }) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [styles.button, styles[kind], off && { opacity: 0.5 }, pressed && { opacity: 0.8 }, style]}
    >
      {busy ? <ActivityIndicator color={kind === "white" ? "#000" : "#fff"} /> : <Text style={[styles.buttonText, kind === "white" && { color: "#000" }]}>{label}</Text>}
    </Pressable>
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
  button: { minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  red: { backgroundColor: color.red },
  white: { backgroundColor: "#fff" },
  ghost: { backgroundColor: color.surface2, borderWidth: 1, borderColor: color.border },
  buttonText: { color: "#fff", fontFamily: font.bold, fontSize: 16 },
  label: { color: color.soft, fontFamily: font.medium, fontSize: 13 },
  hint: { color: color.faint, fontFamily: font.body, fontSize: 12, lineHeight: 17 },
  input: { height: 48, borderRadius: 12, paddingHorizontal: 14, backgroundColor: color.surface2, borderWidth: 1, borderColor: color.border, color: "#fff", fontFamily: font.body, fontSize: 16 },
});
