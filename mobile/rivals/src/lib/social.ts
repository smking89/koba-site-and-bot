// "Continue with Discord / Xbox": the normal koba.games sign-in, opened in a secure browser inside the app.
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { API_BASE, api } from "./api";

export type Provider = "discord" | "xbox";

const base64url = (base64: string) => base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * Returns a session key, or an error to show. The app makes a secret, sends only its SHA-256 to koba.games, and
 * proves it knows the secret when it trades the one-time code for a key, so a code caught by another app is useless.
 */
export async function signInWith(provider: Provider): Promise<{ token: string } | { error: string } | { cancelled: true }> {
  const bytes = Crypto.getRandomBytes(32);
  const verifier = base64url(btoa(String.fromCharCode(...bytes)));
  const challenge = base64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  const returnTo = Linking.createURL("auth");
  const start = `${API_BASE}/api/auth/oauth/${provider}/start?${new URLSearchParams({ from: "app", return: returnTo, challenge })}`;
  const result = await WebBrowser.openAuthSessionAsync(start, returnTo);
  if (result.type !== "success") return { cancelled: true };
  const params = new URL(result.url).searchParams;
  const error = params.get("error");
  if (error) return { error };
  const code = params.get("code");
  if (!code) return { error: "Sign-in didn't finish. Please try again." };
  const res = await api<{ token: string }>("/api/auth/app/exchange", { code, verifier });
  return res.ok ? { token: res.token } : { error: res.error };
}
