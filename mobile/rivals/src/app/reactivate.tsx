import { useState } from "react";
import { router } from "expo-router";
import { Linking } from "react-native";
import { Screen } from "@/components/Screen";
import { Body, Button, ErrorText, Title } from "@/components/ui";
import { api, siteUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export default function Reactivate() {
  const { state, refresh, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (state.status !== "inactive") return null;
  const { lifecycle } = state;
  const deleted = lifecycle.status === "deleted";
  return (
    <Screen back={false}>
      <Title size={30}>{deleted ? "Restore your account?" : "Welcome back"}</Title>
      <Body>
        {deleted
          ? `You deleted this account${lifecycle.closedAt ? ` on ${day(lifecycle.closedAt)}` : ""}. It's kept until ${lifecycle.purgeAt ? day(lifecycle.purgeAt) : "30 days after that"}, then removed for good.`
          : "Your account is deactivated, so your card and chats are hidden. Reactivate to pick up where you left off."}
      </Body>
      <ErrorText text={error} />
      <Button label={deleted ? "Restore my account" : "Reactivate my account"} busy={busy} onPress={async () => {
        setBusy(true);
        const res = await api("/api/auth/reactivate", {});
        setBusy(false);
        if (!res.ok) return setError(res.error);
        await refresh();
        router.replace("/");
      }} />
      <Button label="Download my data on koba.games" kind="ghost" onPress={() => Linking.openURL(siteUrl("/#settings"))} />
      <Button label="Not now, log out" kind="ghost" onPress={async () => { await signOut(); router.replace("/welcome"); }} />
    </Screen>
  );
}
