import { useState } from "react";
import { router } from "expo-router";
import { Text } from "react-native";
import { Screen } from "@/components/Screen";
import { Body, Button, ErrorText, Field } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Me } from "@/lib/types";
import { color, font } from "@/theme";

/** The username is the address of the player's public page: koba.games/@username. */
export default function Username() {
  const { state, setMe } = useAuth();
  const current = state.status === "signedIn" ? state.me.account.username : "";
  const [value, setValue] = useState(current);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = value.trim().replace(/^@/, "").toLowerCase();
  const save = async (next: string) => {
    if (state.status !== "signedIn") return;
    setBusy(true);
    const res = await api<{ username: string }>("/api/auth/username", { username: next });
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    // The username is also the name on the card: keep them the same (with the capitals the player typed).
    if (next && state.me.profile) {
      const card = await api<Me>("/api/rivals/me", { gamertag: value.trim().replace(/^@/, "") });
      if (card.ok) {
        setBusy(false);
        setMe({ ...card, account: { ...card.account, username: res.username } });
        return router.back();
      }
    }
    setBusy(false);
    setMe({ ...state.me, account: { ...state.me.account, username: res.username } });
    router.back();
  };
  return (
    <Screen title="Username">
      <Field label="Username" hint="3 to 20 letters, numbers or underscores." value={value} onChangeText={(t) => { setValue(t); setError(""); }} autoCapitalize="none" autoCorrect={false} maxLength={21} placeholder="yourname" />
      <Text style={{ fontFamily: font.body, fontSize: 14, color: color.muted }}>Your page: <Text style={{ color: "#fff" }}>koba.games/@{clean || "yourname"}</Text></Text>
      <Body muted>Anyone with the link can see your page: your card, score and links. Never your email.</Body>
      <ErrorText text={error} />
      <Button label="Save username" onPress={() => save(clean)} busy={busy} disabled={!clean || clean === current} />
      {current ? <Button label="Remove username and turn off my page" kind="ghost" onPress={() => save("")} disabled={busy} /> : null}
    </Screen>
  );
}
