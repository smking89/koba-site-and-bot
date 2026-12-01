// Sends the player to the right place: welcome, restore, card setup, or the app. Shows the loading screen first.
import { useCallback, useState } from "react";
import { Redirect } from "expo-router";
import { Loading } from "@/components/Loading";
import { useAuth } from "@/lib/auth";

export default function Start() {
  const { state } = useAuth();
  // Once per app open, the loading bar runs to 100% before moving on.
  const [ready, setReady] = useState(false);
  const finish = useCallback(() => setReady(true), []);
  if (!ready) return <Loading done={state.status !== "loading"} onFinished={finish} />;
  if (state.status === "signedOut") return <Redirect href="/welcome" />;
  if (state.status === "inactive") return <Redirect href="/reactivate" />;
  if (state.status !== "signedIn") return null;
  // No card yet, or no username yet (players from before usernames): set them up first.
  if (!state.me.profile || !state.me.account.username) return <Redirect href="/setup" />;
  return <Redirect href="/(tabs)" />;
}
