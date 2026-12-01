// "You matched": a full split screen with both players, a lightning line between them, confetti and Say hi.
import { useEffect } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Avatar, Button } from "@/components/ui";
import { BrandIcon } from "@/components/brand";
import { BigTitle, Confetti, PopIn, buzz } from "@/components/fx";
import { useAuth } from "@/lib/auth";
import type { Platform } from "@/lib/types";
import { color, font } from "@/theme";

function Plate({ name, avatar, platform, score, side }: { name: string; avatar?: string; platform?: Platform; score?: number; side: "top" | "bottom" }) {
  const top = side === "top";
  return (
    <PopIn delay={top ? 150 : 350} style={[st.plate, top ? st.plateTop : st.plateBottom, { backgroundColor: top ? "rgba(70,0,10,0.55)" : "rgba(5,20,70,0.6)" }]}>
      <View style={[st.ring, { borderColor: top ? "#ff6a5c" : "#6fa8ff" }]}>
        <Avatar src={avatar} size={64} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {platform ? <BrandIcon name={platform} size={16} /> : null}
          <Text numberOfLines={1} style={st.name}>{name}</Text>
        </View>
        {typeof score === "number" ? (
          <Text style={st.score}>
            <Text style={{ color: color.gold }}>★ {score}</Text> KOBA Score
          </Text>
        ) : (
          <Text style={st.score}>You</Text>
        )}
      </View>
    </PopIn>
  );
}

export default function Match() {
  const params = useLocalSearchParams<{ id: string; name: string; avatar?: string; platform?: Platform; score?: string }>();
  const { state } = useAuth();
  const me = state.status === "signedIn" ? state.me : null;
  const { width, height } = useWindowDimensions();
  useEffect(() => { buzz.win(); }, []);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));
  const sayHi = () => router.replace({ pathname: "/chat/[id]", params: { id: params.id, name: params.name } });
  // The red half is a big tilted block over the blue background; its bottom edge is the lightning line.
  const tiltH = height * 0.52;
  return (
    <View style={{ flex: 1, backgroundColor: "#0b1a5c", overflow: "hidden" }}>
      <LinearGradient colors={["#1f4fd0", "#0b1a5c"]} style={StyleSheet.absoluteFill} />
      <View style={{ position: "absolute", left: -width * 0.5, top: -height * 0.1, width: width * 2, height: tiltH, transform: [{ rotate: "-11deg" }] }}>
        <LinearGradient colors={["#5c0710", "#c4102a"]} style={StyleSheet.absoluteFill} />
        <View style={st.bolt} />
        <View style={st.boltCore} />
      </View>
      <Confetti />
      <SafeAreaView style={{ flex: 1, justifyContent: "space-between", padding: 20 }}>
        <Plate side="top" name={params.name ?? "Player"} avatar={params.avatar || undefined} platform={params.platform} score={params.score ? Number(params.score) : undefined} />
        <PopIn delay={550} from={0.2}>
          <BigTitle size={72}>MATCH!</BigTitle>
          <Text style={st.sub}>You and {params.name} both want to run it.</Text>
        </PopIn>
        <Plate side="bottom" name={me?.account.username ?? "You"} avatar={me?.account.avatar || undefined} platform={me?.profile?.platform as Platform | undefined} />
        <View style={{ gap: 6 }}>
          <Button label="Say hi" kind="green" onPress={sayHi} />
          <Text onPress={close} accessibilityRole="button" style={st.later}>Keep swiping</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const st = StyleSheet.create({
  plate: { flexDirection: "row", alignItems: "center", gap: 14, padding: 12, paddingRight: 18, borderRadius: 22, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.18)", maxWidth: 340 },
  plateTop: { alignSelf: "flex-start", marginTop: 20 },
  plateBottom: { alignSelf: "flex-end" },
  ring: { borderWidth: 3, borderRadius: 40, padding: 2 },
  name: { fontFamily: font.display, fontSize: 24, color: "#fff", flexShrink: 1, textShadowColor: "rgba(0,0,0,0.6)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  score: { fontFamily: font.bold, fontSize: 13, color: color.soft },
  sub: { alignSelf: "center", fontFamily: font.medium, fontSize: 15, color: "#fff", textAlign: "center", marginTop: 14, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, overflow: "hidden", backgroundColor: "rgba(5,8,30,0.7)" },
  bolt: { position: "absolute", left: 0, right: 0, bottom: -7, height: 14, backgroundColor: "rgba(255,120,220,0.55)", shadowColor: "#ff5ad1", shadowOpacity: 1, shadowRadius: 16, elevation: 12 },
  boltCore: { position: "absolute", left: 0, right: 0, bottom: -2, height: 4, backgroundColor: "#fff" },
  later: { textAlign: "center", fontFamily: font.bold, fontSize: 15, color: "rgba(255,255,255,0.75)", paddingVertical: 8 },
});
