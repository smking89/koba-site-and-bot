// "Continue with Discord / Xbox": the normal koba.games sign-in, opened in a secure browser inside the app.
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { API_BASE, api } from "./api";

export type Provider = "discord" | "xbox";

const base64url = (base64: string) => base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * Where koba.games sends the browser back to. The installed app owns kobarivals://auth; inside Expo Go (testing)
 * that address doesn't exist, so use Expo Go's own address for this project: exp://<computer>:<port>/--/auth.
 */
function returnAddress() {
  const host = Constants.expoConfig?.hostUri;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient && host) return `exp://${host}/--/auth`;
  return Linking.createURL("auth");
}

/**
 * Returns a session key, or an error to show. The app makes a secret and sends only its SHA-256 to koba.games.
 * After sign-in, koba.games says "You're signed in"; when the player closes that page, the app collects the
 * sign-in by sending the secret. Nobody else knows it, so nobody else can collect the sign-in.
 */
export async function signInWith(provider: Provider): Promise<{ token: string } | { error: string } | { cancelled: true }> {
  const bytes = Crypto.getRandomBytes(32);
  const verifier = base64url(btoa(String.fromCharCode(...bytes)));
  const challenge = base64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  const returnTo = returnAddress();
  const start = `${API_BASE}/api/auth/oauth/${provider}/start?${new URLSearchParams({ from: "app", return: returnTo, challenge })}`;
  await WebBrowser.openAuthSessionAsync(start, returnTo);
  // koba.games showed "You're signed in", the player closed it, and the app collects the sign-in
  // with its secret. A short retry covers a close that lands a moment before the sign-in is saved.
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await api<{ token: string }>("/api/auth/app/claim", { verifier });
    if (res.ok) return { token: res.token };
    if (res.status !== 404) return { error: res.error };
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  return { cancelled: true };
}
