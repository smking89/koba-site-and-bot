import { router } from "expo-router";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Button, LOGO } from "@/components/ui";
import { color, font } from "@/theme";

const POINTS = ["Swipe through players near your skill", "Match, then chat and run it together", "Find servers with live players and wipe timers"];

export default function Welcome() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg, padding: 24 }}>
      <Image source={LOGO} style={{ width: 40, height: 40 }} contentFit="contain" />
      <View style={{ flex: 1, justifyContent: "center", gap: 18 }}>
        <View>
          <Text style={big}>MATCH.</Text>
          <Text style={big}>CHAT.</Text>
          <Text style={[big, { color: color.red }]}>PLAY.</Text>
        </View>
        <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 24, color: color.muted }}>Find teammates and servers for Rust PC and Rust Console Edition. Let&apos;s Run It!</Text>
        <View style={{ gap: 8 }}>
          {POINTS.map((point) => (
            <Text key={point} style={{ fontFamily: font.body, fontSize: 15, color: color.soft }}>✓  {point}</Text>
          ))}
        </View>
      </View>
      <View style={{ gap: 12 }}>
        <Button label="Create account" onPress={() => router.push("/register")} />
        <Button label="Log in" kind="white" onPress={() => router.push("/login")} />
        <Text style={{ textAlign: "center", fontFamily: font.body, fontSize: 12, color: color.faint, marginTop: 6 }}>
          By continuing you agree to the KOBA Terms and Code of Conduct.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const big = { fontFamily: font.heading, fontSize: 64, lineHeight: 64, color: "#fff" } as const;
