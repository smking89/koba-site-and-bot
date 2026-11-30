// The KOBA API, on the same site as KOBA Rivals: cookies carry the session, so nothing secret lives in the app.

export type Platform = "playstation" | "xbox" | "steam";
export type Region = "na" | "eu" | "oce" | "asia-sa";
export type Group = "Solo" | "Duo" | "Trio" | "Quad" | "Zerg";

export type RivalsProfile = {
  gamertag: string;
  platform: Platform;
  region: Region;
  country: string;
  groupSize: Group;
  bio: string;
  tags: string[];
  socials: Partial<Record<"discord" | "kick" | "twitch" | "youtube" | "website", string>>;
  discoverable: boolean;
  showOnline: boolean;
};

export type Me = {
  profile: RivalsProfile | null;
  account: { name: string; username: string; email: string; kobaId: string; role: "player" | "owner"; hasPassword: boolean; linked: { discord: boolean; xbox: boolean }; avatar: string; createdAt: number };
  stats: { level: number; exp: number; kills: number; deaths: number; wipes: number; raids: number; hours: number; score: number };
  options: { tags: string[] };
};

type Reply<T> = ({ ok: true } & T) | { ok: false; error: string };

export async function api<T = Record<string, never>>(path: string, body?: unknown): Promise<Reply<T>> {
  try {
    const res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) return { ok: false, error: data?.error || "Something went wrong. Try again." };
    return data as Reply<T>;
  } catch {
    return { ok: false, error: "Can't reach KOBA. Check your connection and try again." };
  }
}

export const REGION_LABEL: Record<Region, string> = { na: "NA", eu: "EU", oce: "OCE", "asia-sa": "Asia / SA" };
export const PLATFORM_NAME: Record<Platform, string> = { playstation: "PlayStation", xbox: "Xbox", steam: "Steam" };

/** Common countries first; the flag on a card comes from this code. */
export const COUNTRIES: [string, string][] = [
  ["", "Don't show"], ["US", "United States"], ["CA", "Canada"], ["GB", "United Kingdom"], ["IE", "Ireland"], ["AU", "Australia"], ["NZ", "New Zealand"],
  ["DE", "Germany"], ["FR", "France"], ["NL", "Netherlands"], ["BE", "Belgium"], ["SE", "Sweden"], ["NO", "Norway"], ["DK", "Denmark"], ["FI", "Finland"],
  ["PL", "Poland"], ["ES", "Spain"], ["PT", "Portugal"], ["IT", "Italy"], ["UA", "Ukraine"], ["CZ", "Czechia"], ["AT", "Austria"], ["CH", "Switzerland"],
  ["BR", "Brazil"], ["MX", "Mexico"], ["AR", "Argentina"], ["CL", "Chile"], ["JP", "Japan"], ["KR", "South Korea"], ["PH", "Philippines"], ["SG", "Singapore"],
  ["IN", "India"], ["ZA", "South Africa"], ["TR", "Türkiye"],
];

/** Squares and shrinks a picture in the browser before upload (512 × 512 JPEG). */
export function squareImage(file: File, size = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.9));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't a picture we can read."));
    };
    img.src = url;
  });
}
