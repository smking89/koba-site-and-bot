import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { LOGO } from "./ui";
import { font } from "@/theme";

/** The bar at the top of each tab: logo (goes home), title, and optional buttons. */
export function TopBar({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 16 }}>
      <Pressable onPress={() => router.navigate("/(tabs)")} accessibilityLabel="KOBA Rivals home" hitSlop={8}>
        <Image source={LOGO} style={{ width: 34, height: 34 }} contentFit="contain" />
      </Pressable>
      <Text style={{ flex: 1, textAlign: "center", fontFamily: font.heading, fontSize: 20, color: "#fff", textShadowColor: "rgba(10,16,60,0.8)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 }}>{title}</Text>
      <View style={{ minWidth: 34, alignItems: "flex-end", flexDirection: "row", gap: 14, justifyContent: "flex-end" }}>{right}</View>
    </View>
  );
}
