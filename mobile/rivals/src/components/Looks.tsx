// Card looks won on the rewards wheel: how each kind is drawn, as a swatch in Rewards and on a player's card.
import type { ReactNode } from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import type { Look } from "@/lib/rewards";
import { font } from "@/theme";

const pair = (colors: string[]): [string, string, ...string[]] => (colors.length >= 2 ? (colors as [string, string, ...string[]]) : [colors[0], colors[0]]);

/** One look as a little tile: a frame, a name colour ("Aa"), an avatar ring or a card background. */
export function LookSwatch({ look, size = 64 }: { look: Pick<Look, "kind" | "colors">; size?: number }) {
  const radius = size * 0.24;
  if (look.kind === "name") {
    return (
      <View style={[st.tile, { width: size, height: size, borderRadius: radius }]}>
        <Text style={{ fontFamily: font.display, fontSize: size * 0.42, color: look.colors[0] }}>Aa</Text>
      </View>
    );
  }
  if (look.kind === "ring") {
    return (
      <View style={[st.tile, { width: size, height: size, borderRadius: radius }]}>
        <LinearGradient colors={pair(look.colors)} style={{ width: size * 0.66, height: size * 0.66, borderRadius: size, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: size * 0.5, height: size * 0.5, borderRadius: size, backgroundColor: "#24305e" }} />
        </LinearGradient>
      </View>
    );
  }
  if (look.kind === "background") {
    return <LinearGradient colors={pair(look.colors)} style={{ width: size, height: size, borderRadius: radius, borderWidth: 1, borderColor: "rgba(255,255,255,0.18)" }} />;
  }
  return (
    <LinearGradient colors={pair(look.colors)} style={{ width: size, height: size, borderRadius: radius, padding: size * 0.09 }}>
      <View style={{ flex: 1, borderRadius: radius * 0.7, backgroundColor: "#1a2c78" }} />
    </LinearGradient>
  );
}

/** A coloured ring around an avatar (`size` is the avatar's size). */
export function Ring({ colors, size, children }: { colors?: string[]; size: number; children: ReactNode }) {
  if (!colors) return <>{children}</>;
  const pad = Math.max(3, Math.round(size * 0.06));
  return (
    <LinearGradient colors={pair(colors)} style={{ width: size + pad * 2, height: size + pad * 2, borderRadius: size, alignItems: "center", justifyContent: "center" }}>
      {children}
    </LinearGradient>
  );
}

/** A card frame: a gradient border around the card (radius matches Panel). */
export function Frame({ colors, children, style }: { colors?: string[]; children: ReactNode; style?: ViewStyle }) {
  if (!colors) return <>{children}</>;
  return (
    <LinearGradient colors={pair(colors)} style={[{ borderRadius: 23, padding: 3 }, style]}>
      {children}
    </LinearGradient>
  );
}

/** A card background drawn over the panel's blue (keeps the panel's shape). */
export function CardBackground({ colors }: { colors?: string[] }) {
  if (!colors) return null;
  return <LinearGradient colors={pair(colors)} style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} pointerEvents="none" />;
}

const st = StyleSheet.create({
  tile: { alignItems: "center", justifyContent: "center", backgroundColor: "#141d40", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
});
