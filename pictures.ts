// Profile pictures from a player's connected accounts (Discord, Steam, Xbox; PlayStation later).
// KOBA keeps the picture address each service gives us. When the player picks one, KOBA downloads that image once
// and saves its own copy, like an upload, so cards never depend on another site staying up.

export type PictureSource = "discord" | "steam" | "xbox" | "playstation";
export const PICTURE_SOURCES: PictureSource[] = ["discord", "steam", "xbox", "playstation"];

/** Only these image hosts are ever downloaded from. */
const ALLOWED_HOSTS = ["cdn.discordapp.com", "steamstatic.com", "akamaihd.net", "xboxlive.com", "playstation.net"];

export function pictureHostAllowed(address: string) {
  try {
    const url = new URL(address);
    if (url.protocol !== "https:") return false;
    return ALLOWED_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

/** Discord's picture address for a user, or undefined when they use Discord's default picture. */
export function discordPicture(userId: string, avatarHash: string | null | undefined) {
  if (!userId || !avatarHash || !/^(a_)?[0-9a-f]{16,40}$/i.test(avatarHash)) return undefined;
  return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.png?size=512`;
}

/** The picture each connected account offers, in a fixed order. */
export function pictureOptions(account: { pictures?: Partial<Record<PictureSource, string>>; achievements?: { links?: Partial<Record<string, { picture?: string }>> } }) {
  const out: { source: PictureSource; url: string }[] = [];
  for (const source of PICTURE_SOURCES) {
    const url = source === "discord" ? account.pictures?.discord : account.achievements?.links?.[source]?.picture;
    if (url && pictureHostAllowed(url)) out.push({ source, url });
  }
  return out;
}

/** Downloads a picture (allowed hosts only, images only, at most 2 MB) and returns it as a data URL. */
export async function fetchPicture(address: string, fetcher: typeof fetch = fetch) {
  if (!pictureHostAllowed(address)) throw new Error("That picture can't be used.");
  const res = await fetcher(address, { redirect: "error", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error("That service didn't send the picture. Try again later.");
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(type)) throw new Error("That picture isn't an image KOBA can use.");
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length || bytes.length > 2_000_000) throw new Error("That picture is too large.");
  return `data:${type === "image/jpg" ? "image/jpeg" : type};base64,${bytes.toString("base64")}`;
}
