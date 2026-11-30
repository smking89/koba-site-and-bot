import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "@/lib/auth";
import { signInWith, type Provider } from "@/lib/social";
import { color, font } from "@/theme";
import { BrandIcon } from "./brand";
import { ErrorText } from "./ui";

/** Continue with Discord / Continue with Xbox. New players get an account; returning ones are signed in. */
export function SocialButtons() {
  const { signIn } = useAuth();
  const [busy, setBusy] = useState<Provider | null>(null);
  const [error, setError] = useState("");
  const go = async (provider: Provider) => {
    setBusy(provider);
    setError("");
    const result = await signInWith(provider);
    if ("token" in result) {
      await signIn(result.token);
      router.replace("/");
      return;
    }
    setBusy(null);
    if ("error" in result) setError(result.error);
  };
  return (
    <View style={{ gap: 10 }}>
      {(["discord", "xbox"] as Provider[]).map((provider) => (
        <Pressable key={provider} onPress={() => go(provider)} disabled={Boolean(busy)} accessibilityRole="button"
          style={({ pressed }) => ({ minHeight: 52, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: color.surface2, borderWidth: 1, borderColor: color.border, opacity: busy && busy !== provider ? 0.5 : pressed ? 0.8 : 1 })}>
          <BrandIcon name={provider} size={20} />
          <Text style={{ fontFamily: font.bold, fontSize: 16, color: "#fff" }}>
            {busy === provider ? "Opening…" : `Continue with ${provider === "discord" ? "Discord" : "Xbox"}`}
          </Text>
        </Pressable>
      ))}
      <ErrorText text={error} />
    </View>
  );
}

export function OrEmail() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 2 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: color.border }} />
      <Text style={{ fontFamily: font.medium, fontSize: 12, color: color.faint, letterSpacing: 1 }}>OR USE EMAIL</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: color.border }} />
    </View>
  );
}
