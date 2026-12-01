// A friendly empty screen: kit art floating gently, a short line, one clear main action and an optional link.
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { Image } from "expo-image";
import { Button } from "./ui";
import { color, font } from "@/theme";

export const EMPTY_ART = {
  star: require("../../assets/kit/milestone-grand.png"),
  chest: require("../../assets/kit/chest-milestone.png"),
  gift: require("../../assets/kit/chest-streak.png"),
  gem: require("../../assets/kit/icon-gem.png"),
  /** The clan Leader and team Captain rank badges. */
  leader: require("../../assets/ranks/rank-25.png"),
  captain: require("../../assets/ranks/rank-24.png"),
};

export function EmptyState({ art, title, text, action, link, children }: {
  art: keyof typeof EMPTY_ART;
  title: string;
  text: string;
  action?: { label: string; onPress: () => void; kind?: "red" | "green" };
  link?: { label: string; onPress: () => void };
  children?: ReactNode;
}) {
  const [float] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float]);
  const translateY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] });
  const scale = float.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  return (
    <View style={{ alignItems: "center", paddingVertical: 36, paddingHorizontal: 20, gap: 10 }}>
      <View style={{ width: 150, height: 150, alignItems: "center", justifyContent: "center" }}>
        <Animated.View style={{ transform: [{ translateY }, { scale }] }}>
          <Image source={EMPTY_ART[art]} style={{ width: 120, height: 120 }} contentFit="contain" />
        </Animated.View>
      </View>
      <Text style={{ fontFamily: font.heading, fontSize: 22, color: "#fff", textAlign: "center" }}>{title}</Text>
      <Text style={{ fontFamily: font.body, fontSize: 15, lineHeight: 22, color: color.soft, textAlign: "center", maxWidth: 320 }}>{text}</Text>
      {children}
      {action ? <Button label={action.label} kind={action.kind ?? "red"} onPress={action.onPress} style={{ alignSelf: "stretch", marginTop: 8 }} /> : null}
      {link ? (
        <Text onPress={link.onPress} accessibilityRole="link" style={{ fontFamily: font.bold, fontSize: 15, color: color.muted, paddingVertical: 8 }}>
          {link.label}
        </Text>
      ) : null}
    </View>
  );
}
