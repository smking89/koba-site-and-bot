/**
 * KOBA Rivals player profiles: what a player shows on their swipe card.
 *
 * Stored on the account (account.rivals). Stats (kills, wipes, play time) are not editable here; they come
 * from linked servers later, so a new profile shows zeros. The avatar is the account's profile picture
 * (POST /api/profile), so it is the same picture everywhere on KOBA.
 */

export const RIVALS_PLATFORMS = ["playstation", "xbox", "steam"] as const;
export const RIVALS_REGIONS = ["na", "eu", "oce", "asia-sa"] as const;
export const RIVALS_GROUPS = ["Solo", "Duo", "Trio", "Quad", "Zerg"] as const;
/** Playstyle tags a player can pick (up to three). */
export const RIVALS_TAGS = [
  "PvP Roamer", "Raider", "Defender", "Builder", "Electrician", "Farmer", "Monuments", "Clan",
  "Mic Required", "Chill", "Night Owl", "Weekend", "Wipe Day", "New Player", "Competitive",
] as const;
const SOCIAL_KEYS = ["discord", "kick", "twitch", "youtube", "website"] as const;
const MAX_TAGS = 3;

export type RivalsProfile = {
  gamertag: string;
  platform: (typeof RIVALS_PLATFORMS)[number];
  region: (typeof RIVALS_REGIONS)[number];
  /** ISO 3166 two-letter code for the flag, or "". */
  country: string;
  groupSize: (typeof RIVALS_GROUPS)[number];
  bio: string;
  tags: string[];
  socials: Partial<Record<(typeof SOCIAL_KEYS)[number], string>>;
  /** Appear in other players' matchmaking. */
  discoverable: boolean;
  /** Show the green online dot. */
  showOnline: boolean;
  updatedAt: number;
};

type Result = { ok: true; profile: RivalsProfile } | { ok: false; error: string };

const pick = <T extends readonly string[]>(list: T, value: unknown, fallback: T[number]): T[number] =>
  (list as readonly string[]).includes(String(value)) ? (String(value) as T[number]) : fallback;

function cleanUrl(raw: unknown, label: string): string | { error: string } {
  let value = String(raw ?? "").trim();
  if (!value) return "";
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname.includes(".")) return { error: `Enter a valid https ${label} link.` };
    if (url.href.length > 200) return { error: `${label} links must be 200 characters or less.` };
    return url.href;
  } catch {
    return { error: `Enter a valid ${label} link.` };
  }
}

/** Checks and cleans a profile from the app. Unknown fields are ignored; missing ones keep their old value. */
export function normalizeRivalsProfile(body: Record<string, any>, existing?: RivalsProfile | null): Result {
  const base: RivalsProfile = existing ?? {
    gamertag: "", platform: "playstation", region: "na", country: "", groupSize: "Duo", bio: "", tags: [], socials: {}, discoverable: true, showOnline: true, updatedAt: 0,
  };
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);

  const gamertag = has("gamertag") ? String(body.gamertag ?? "").trim() : base.gamertag;
  if (!/^[A-Za-z0-9 _.\-]{2,24}$/.test(gamertag)) return { ok: false, error: "Gamertags are 2 to 24 letters, numbers, spaces, dots, dashes or underscores." };

  const bio = has("bio") ? String(body.bio ?? "").trim().replace(/\s+/g, " ") : base.bio;
  if (bio.length > 200) return { ok: false, error: "Keep your bio to 200 characters." };

  const country = has("country") ? String(body.country ?? "").trim().toUpperCase() : base.country;
  if (country && !/^[A-Z]{2}$/.test(country)) return { ok: false, error: "Choose a country." };

  let tags = base.tags;
  if (has("tags")) {
    if (!Array.isArray(body.tags)) return { ok: false, error: "Choose your playstyle." };
    tags = [...new Set(body.tags.map((tag: unknown) => String(tag)))].filter((tag) => (RIVALS_TAGS as readonly string[]).includes(tag));
    if (tags.length > MAX_TAGS) return { ok: false, error: `Pick up to ${MAX_TAGS} playstyle tags.` };
  }

  const socials: RivalsProfile["socials"] = { ...base.socials };
  if (has("socials")) {
    for (const key of SOCIAL_KEYS) {
      const cleaned = cleanUrl(body.socials?.[key], key === "website" ? "website" : key[0].toUpperCase() + key.slice(1));
      if (typeof cleaned === "object") return { ok: false, error: cleaned.error };
      if (cleaned) socials[key] = cleaned;
      else delete socials[key];
    }
  }

  return {
    ok: true,
    profile: {
      gamertag,
      platform: has("platform") ? pick(RIVALS_PLATFORMS, body.platform, base.platform) : base.platform,
      region: has("region") ? pick(RIVALS_REGIONS, body.region, base.region) : base.region,
      country,
      groupSize: has("groupSize") ? pick(RIVALS_GROUPS, body.groupSize, base.groupSize) : base.groupSize,
      bio,
      tags,
      socials,
      discoverable: has("discoverable") ? Boolean(body.discoverable) : base.discoverable,
      showOnline: has("showOnline") ? Boolean(body.showOnline) : base.showOnline,
      updatedAt: Date.now(),
    },
  };
}

/** The signed-in player's own view: profile (or null before onboarding), account basics and starting stats. */
export function rivalsMe(account: { id: string; name: string; email?: string; kobaId?: string; passwordHash?: string; discordId?: string; xboxId?: string; role: string; createdAt: number; rivals?: RivalsProfile }, avatar?: string) {
  return {
    ok: true,
    profile: account.rivals ?? null,
    account: {
      name: account.name,
      email: account.email ?? "",
      kobaId: account.kobaId ?? "",
      role: account.role,
      hasPassword: Boolean(account.passwordHash),
      linked: { discord: Boolean(account.discordId), xbox: Boolean(account.xboxId) },
      avatar: avatar ?? "",
      createdAt: account.createdAt,
    },
    // Stats arrive from linked servers later; a new player starts at zero.
    stats: { level: 1, exp: 0, kills: 0, deaths: 0, wipes: 0, raids: 0, hours: 0, score: 0 },
    options: { platforms: RIVALS_PLATFORMS, regions: RIVALS_REGIONS, groups: RIVALS_GROUPS, tags: RIVALS_TAGS },
  };
}
