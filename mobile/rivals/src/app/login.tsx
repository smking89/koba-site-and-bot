import { useState } from "react";
import { router } from "expo-router";
import { Text } from "react-native";
import { Screen } from "@/components/Screen";
import { OrEmail, SocialButtons } from "@/components/SocialButtons";
import { Button, ErrorText, Field, Title } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { color, font } from "@/theme";

export default function LogIn() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError("");
    const res = await api<{ token?: string }>("/api/auth/login", { email: email.trim(), password });
    if (!res.ok || !res.token) {
      setBusy(false);
      return setError(res.ok ? "Sign-in didn't finish. Please try again." : res.error);
    }
    await signIn(res.token);
    router.replace("/");
  };
  return (
    <Screen>
      <Title size={30}>Log in</Title>
      <SocialButtons />
      <OrEmail />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      <ErrorText text={error} />
      <Button label="Log in" onPress={submit} busy={busy} disabled={!email || !password} />
      <Text style={{ fontFamily: font.body, fontSize: 14, color: color.muted, textAlign: "center" }} onPress={() => router.replace("/register")}>
        New here? <Text style={{ color: color.red, fontFamily: font.bold }}>Create an account</Text>
      </Text>
    </Screen>
  );
}
