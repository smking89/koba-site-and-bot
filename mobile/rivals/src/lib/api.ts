// The KOBA API on koba.games. The app signs in with a session key kept in the phone's secure storage.
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/** koba.games, unless a test build sets EXPO_PUBLIC_API_BASE ("" means the same site the app is served from). */
export const API_BASE: string = process.env.EXPO_PUBLIC_API_BASE ?? ((Constants.expoConfig?.extra?.apiBase as string) || "https://koba.games");
const KEY = "koba_session";

let token: string | null = null;

/** Web builds (for testing) keep the key for the tab only; phones use the secure store. */
async function readKey() {
  if (Platform.OS === "web") return null;
  return SecureStore.getItemAsync(KEY);
}

export async function loadSession() {
  token = await readKey();
  return token;
}

export async function saveSession(next: string | null) {
  token = next;
  if (Platform.OS === "web") return;
  if (next) await SecureStore.setItemAsync(KEY, next);
  else await SecureStore.deleteItemAsync(KEY);
}

export type Reply<T> = ({ ok: true } & T) | { ok: false; error: string; status?: number };

export async function api<T = Record<string, never>>(path: string, body?: unknown): Promise<Reply<T>> {
  try {
    const res = await fetch(API_BASE + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "X-KOBA-Client": "app",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) return { ok: false, error: data?.error || "Something went wrong. Please try again.", status: res.status };
    return data as Reply<T>;
  } catch {
    return { ok: false, error: "Can't reach KOBA. Check your connection and try again." };
  }
}

/** Links that open in the browser (public pages, legal) use the same site. */
export const siteUrl = (path: string) => API_BASE + path;

/**
 * Pictures from KOBA (uploads, map images, badge art) come back as site paths like /uploads/abc.jpg. A browser
 * fills in the site, a phone can't: this gives the full koba.games address. Full addresses pass through unchanged.
 */
export const assetUrl = (src: string) => (src.startsWith("/") ? siteUrl(src) : src);
