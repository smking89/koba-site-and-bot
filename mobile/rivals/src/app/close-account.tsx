// Deactivate (hidden until you sign in again) or delete (hidden now, removed for good after 30 days).
import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Screen } from "@/components/Screen";
import { Body, Button, ErrorText, Field, Title } from "@/components/ui";
import { closeAccount } from "@/lib/account";
import { saveSession } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const COPY = {
  deactivate: {
    title: "Deactivate account",
    word: "DEACTIVATE",
    note: "Your card, chats and public page are hidden until you sign in again and reactivate. Nothing is deleted.",
    button: "Deactivate my account",
  },
  delete: {
    title: "Delete account",
    word: "DELETE",
    note: "Your account is hidden now and deleted for good after 30 days, with your card, photo, chats and public page. Sign in before then to restore it. Download your data first if you want a copy.",
    button: "Delete my account",
  },
} as const;

export default function CloseAccount() {
  const { kind = "deactivate" } = useLocalSearchParams<{ kind?: "deactivate" | "delete" }>();
  const copy = COPY[kind === "delete" ? "delete" : "deactivate"];
  const { state, refresh } = useAuth();
  const hasPassword = state.status === "signedIn" && state.me.account.hasPassword;
  const [password, setPassword] = useState("");
  const [word, setWord] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const res = await closeAccount(kind === "delete" ? "delete" : "deactivate", password);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    // The server already signed this phone out; forget the key and start over.
    await saveSession(null);
    await refresh();
    router.replace("/welcome");
  };
  return (
    <Screen title={copy.title}>
      <Title size={26}>{copy.title}</Title>
      <Body>{copy.note}</Body>
      {hasPassword ? <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" /> : null}
      <Field label={`Type ${copy.word} to confirm`} value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} />
      <ErrorText text={error} />
      <Button label={copy.button} onPress={submit} busy={busy} disabled={word.trim().toUpperCase() !== copy.word || (hasPassword && !password)} />
    </Screen>
  );
}
