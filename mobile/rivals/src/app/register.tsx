import { useState } from "react";
import { router } from "expo-router";
import { Text } from "react-native";
import { Screen } from "@/components/Screen";
import { OrEmail, SocialButtons } from "@/components/SocialButtons";
import { Body, Button, ErrorText, Field, Title } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { color, font } from "@/theme";

export default function Register() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError("");
    const res = await api<{ token?: string }>("/api/auth/register", { email: email.trim(), password, accountType: "player" });
    if (!res.ok || !res.token) {
      setBusy(false);
      return setError(res.ok ? "Sign-up didn't finish. Please try again." : res.error);
    }
    await signIn(res.token);
    router.replace("/");
  };
  return (
    <Screen>
      <Title size={30}>Create your account</Title>
      <Body muted>One KOBA account for KOBA Rivals and KOBA Play.</Body>
      <SocialButtons />
      <OrEmail />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <Field label="Password" hint="At least 8 characters." value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <ErrorText text={error} />
      <Button label="Create account" onPress={submit} busy={busy} disabled={!email || password.length < 8} />
      <Text style={{ fontFamily: font.body, fontSize: 14, color: color.muted, textAlign: "center" }} onPress={() => router.replace("/login")}>
        Already have an account? <Text style={{ color: color.red, fontFamily: font.bold }}>Log in</Text>
      </Text>
    </Screen>
  );
}
