// Sends the player to the right place: welcome, restore, card setup, or the app.
import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { color } from "@/theme";

export default function Start() {
  const { state } = useAuth();
  if (state.status === "loading") return <View style={{ flex: 1, backgroundColor: color.bg, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color="#fff" /></View>;
  if (state.status === "signedOut") return <Redirect href="/welcome" />;
  if (state.status === "inactive") return <Redirect href="/reactivate" />;
  // No card yet, or no username yet (players from before usernames): set them up first.
  if (!state.me.profile || !state.me.account.username) return <Redirect href="/setup" />;
  return <Redirect href="/(tabs)" />;
}
