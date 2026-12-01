// "Continue with Discord / Xbox": the normal koba.games sign-in, opened in a secure browser inside the app.
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { API_BASE, api } from "./api";

export type Provider = "discord" | "xbox";

/**
 * The secret of a sign-in in progress, kept in secure storage: some Android phones close the app while the
 * sign-in page is open, so the restarted app needs it to collect the finished sign-in (resumeSignIn).
 */
const PENDING = "koba_pending_signin";
const PENDING_MS = 5 * 60_000;

async function rememberPending(verifier: string | null) {
  if (Platform.OS === "web") return;
  if (verifier) await SecureStore.setItemAsync(PENDING, JSON.stringify({ verifier, at: Date.now() }));
  else await SecureStore.deleteItemAsync(PENDING);
}

/** On start-up: if a Discord/Xbox sign-in was in progress when the app closed, collect it now. */
export async function resumeSignIn(): Promise<string | null> {
  if (Platform.OS === "web") return null;
  const saved = await SecureStore.getItemAsync(PENDING).catch(() => null);
  if (!saved) return null;
  try {
    const { verifier, at } = JSON.parse(saved) as { verifier: string; at: number };
    if (Date.now() - at > PENDING_MS) return null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await api<{ token: string }>("/api/auth/app/claim", { verifier });
      if (res.ok) return res.token;
      if (res.status !== 404) return null;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    return null;
  } finally {
    await rememberPending(null);
  }
}

const base64url = (base64: string) => base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * Where koba.games sends the browser back to. The installed app owns kobarivals://auth; inside Expo Go (testing)
 * that address doesn't exist, so use Expo Go's own address for this project: exp://<computer>:<port>/--/auth.
 */
export function returnAddress() {
  // Expo Go fills in expoGoConfig; the installed app (and test builds) don't, and own kobarivals://.
  const host = Constants.expoConfig?.hostUri;
  if ((Constants.expoGoConfig || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) && host) return `exp://${host}/--/auth`;
  return "kobarivals://auth";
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
  await rememberPending(verifier);
  // Keep asking koba.games for the finished sign-in from the moment the browser opens. Some phones never tell
  // the app that the browser was closed, so waiting for that alone can hang forever.
  let browserClosed = false;
  let closedAt = 0;
  WebBrowser.openAuthSessionAsync(start, returnTo)
    .catch(() => null)
    .finally(() => {
      browserClosed = true;
      closedAt = Date.now();
    });
  const startedAt = Date.now();
  while (Date.now() - startedAt < 5 * 60_000) {
    const res = await api<{ token: string }>("/api/auth/app/claim", { verifier });
    // Done (or failed). The player closes the page themselves ("You're signed in. Close this page…"): closing it
    // from the app as well made the player's own tap land on the app and close it on some Android phones.
    if (res.ok || res.status !== 404) {
      await rememberPending(null);
      return res.ok ? { token: res.token } : { error: res.error };
    }
    // The player closed the browser without finishing: give it a few seconds, then stop.
    if (browserClosed && Date.now() - closedAt > 4000) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  await rememberPending(null);
  return { cancelled: true };
}
