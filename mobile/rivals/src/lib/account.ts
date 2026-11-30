// Account actions inside the app (Apple and Google require deletion to be possible in the app itself).
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { API_BASE, api, loadSession } from "./api";

/** Saves a copy of the account's data as a file and opens the share sheet so the player can keep it. */
export async function downloadMyData(): Promise<string | null> {
  const token = await loadSession();
  try {
    const res = await fetch(`${API_BASE}/api/auth/export`, { headers: { "X-KOBA-Client": "app", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    if (!res.ok) return "Couldn't get your data. Please try again.";
    const text = await res.text();
    const file = new File(Paths.cache, `koba-account-data-${new Date().toISOString().slice(0, 10)}.json`);
    await Promise.resolve(file.write(text));
    if (!(await Sharing.isAvailableAsync())) return "Sharing isn't available on this phone.";
    await Sharing.shareAsync(file.uri, { mimeType: "application/json", dialogTitle: "Your KOBA data" });
    return null;
  } catch {
    return "Couldn't save your data. Please try again.";
  }
}

export async function closeAccount(kind: "deactivate" | "delete", password: string) {
  return api(`/api/auth/${kind}`, { confirm: kind === "delete" ? "DELETE" : "DEACTIVATE", password });
}
