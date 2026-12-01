// Sends the player to the right place: welcome, restore, card setup, or the app. Shows the loading screen first.
import { useCallback, useState } from "react";
import { Redirect } from "expo-router";
import { View } from "react-native";
import { color } from "@/theme";
import { Loading } from "@/components/Loading";
import { useAuth } from "@/lib/auth";

/** The loading screen plays once per app open, not again after signing in (which comes back here). */
let loadingShown = false;

export default function Start() {
  const { state } = useAuth();
  const [ready, setReady] = useState(loadingShown);
  const finish = useCallback(() => {
    loadingShown = true;
    setReady(true);
  }, []);
  if (!ready) return <Loading done={state.status !== "loading"} onFinished={finish} />;
  if (state.status === "loading") return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  if (state.status === "signedOut") return <Redirect href="/welcome" />;
  if (state.status === "inactive") return <Redirect href="/reactivate" />;
  if (state.status !== "signedIn") return null;
  // No card yet, or no username yet (players from before usernames): set them up first.
  if (!state.me.profile || !state.me.account.username) return <Redirect href="/setup" />;
  return <Redirect href="/(tabs)" />;
}
