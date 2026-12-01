"use client";

import { SiteFooter } from "./SiteFooter";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { api, PLATFORM_NAME } from "@/lib/api";
import type { Platform, SocialKey, Socials } from "@/lib/types";
import { PlatformIcon, SocialIcon } from "./brand-icons";
import { Avatar } from "./Avatar";
import { flagOf } from "./card/Card";
import { Big } from "./Big";

type PublicPlayer = {
  username: string;
  name: string;
  platform: Platform;
  online: boolean;
  bio: string;
  country: string;
  region: string;
  groupSize: string;
  tags: string[];
  socials: Socials;
  avatar?: string;
  /** One set across every game and platform, from PlayFab: score (the KOBA Score), level, kills, wins, hours… */
  stats: Record<string, number>;
  /** Card looks won on the KOBA rewards wheel: avatar ring and name colour show here. */
  look?: { frame?: string[]; name?: string; ring?: string[]; background?: string[] };
  /** Days in a row they've checked in to KOBA, and their best. */
  streak?: { current: number; longest: number };
  achievements?: {
    platforms: { platform: "xbox" | "steam" | "playstation"; name: string; games: number; unlocked: number; points: number }[];
    recent: { platform: "xbox" | "steam" | "playstation"; game: string; name: string; icon?: string; at: number; rarity?: number; points: number }[];
  };
};

const LINKS: { key: SocialKey; label: string }[] = [
  { key: "discord", label: "Discord" },
  { key: "twitch", label: "Twitch" },
  { key: "kick", label: "Kick" },
  { key: "youtube", label: "YouTube" },
  { key: "website", label: "Website" },
];

const n = (value: number) => value.toLocaleString("en-US");

/** koba.games/@username: who the player is, their score in each game, and their links. */
export function PublicProfile() {
  const [state, setState] = useState<{ status: "loading" } | { status: "missing"; name: string } | { status: "ready"; player: PublicPlayer }>({ status: "loading" });

  useEffect(() => {
    const name = decodeURIComponent(window.location.pathname.replace(/^\/@?/, "").replace(/\/$/, "").replace(/^u\/?/, ""));
    if (!name) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
      setState({ status: "missing", name: "" });
      return;
    }
    api<{ player: PublicPlayer }>(`/api/players/${encodeURIComponent(name)}`).then((res) => {
      if (!res.ok) return setState({ status: "missing", name });
      document.title = `${res.player.name} (@${res.player.username}) · KOBA`;
      setState({ status: "ready", player: res.player });
    });
  }, []);

  if (state.status === "loading") return <div className="rv-splash"><img className="rv-logo-mark" src="/assets/app/rivals-r.png" alt="KOBA" width={120} height={120} /></div>;

  if (state.status === "missing") {
    return (
      <>
      <main className="rv-pub rv-pub--empty">
        <Link href="/" aria-label="KOBA home"><img className="rv-logo-mark" src="/assets/app/rivals-r.png" alt="KOBA" width={56} height={56} /></Link>
        <h1 className="rv-pub__missing">{state.name ? `No player called @${state.name}` : "No player here"}</h1>
        <p className="text-white/60">Check the spelling, or find teammates on KOBA Rivals.</p>
        <Link className="rv-fbtn rv-fbtn--red rv-fbtn--inline mt-6" href="/"><span className="rv-fbtn__in">Open KOBA Rivals</span></Link>
      </main>
      <SiteFooter />
      </>
    );
  }

  const { player } = state;
  const links = LINKS.filter((link) => player.socials[link.key]);
  return (
    <>
    <main className="rv-pub">
      {player.avatar ? <div className="rv-pub__bg" style={{ backgroundImage: `url("${player.avatar}")` }} aria-hidden /> : null}
      <header className="rv-pub__top">
        <Link href="/" aria-label="KOBA home"><img className="rv-logo-mark" src="/assets/app/rivals-r.png" alt="KOBA" width={40} height={40} /></Link>
      </header>

      <div className="rv-pub__grid">
        <section className="rv-pub__who">
          <div className="rv-pub__photo" style={player.look?.ring ? { border: "none", padding: 10, background: `linear-gradient(160deg, ${player.look.ring.join(", ")})` } : undefined}>
            <Avatar name={player.name} src={player.avatar} size={148} />
            {player.online ? <span className="rv-pub__online" title="Online" /> : null}
          </div>
          <h1 className="rv-pub__name" aria-label={player.name}><Big tone="white" fill={player.look?.name}>{player.name}</Big></h1>
          <p className="rv-pub__handle">@{player.username}</p>
          <p className="rv-pub__line">
            <PlatformIcon platform={player.platform} className="size-4 text-white" />
            {PLATFORM_NAME[player.platform]} · {player.region} {flagOf(player.country)}
          </p>
          {player.bio ? <p className="rv-pub__bio">{player.bio}</p> : null}
          {player.streak?.current ? (
            <p className="rv-pub__streak">
              <img src="/assets/app/streak-icon.png" alt="" width={28} height={28} />
              {player.streak.current}-day streak
            </p>
          ) : null}

          <KobaScore stats={player.stats} />
          {player.achievements?.recent.length ? <RecentAchievements list={player.achievements.recent} platforms={player.achievements.platforms} /> : null}
        </section>

        <nav className="rv-pub__links" aria-label={`${player.name}'s links`}>
          {links.map((link) => (
            <a key={link.key} className={`rv-pub__link rv-pub__link--${link.key}`} href={player.socials[link.key]} target="_blank" rel="noopener noreferrer">
              <span>{link.label}</span>
              <SocialIcon name={link.key} className="size-6 text-white" />
            </a>
          ))}
          <Link className="rv-pub__link rv-pub__link--koba" href="/">
            <span>Find teammates on KOBA Rivals</span>
            <ArrowUpRight className="size-6" aria-hidden />
          </Link>
        </nav>
      </div>
    </main>
    <SiteFooter />
    </>
  );
}

/** The stats KOBA labels; any other stat a game tracks is shown with its own name. */
const LABELS: Record<string, string> = { level: "Level", exp: "EXP", wins: "Wins", matches: "Matches", kills: "Kills", deaths: "Deaths", hours: "Hours", wipes: "Wipes", raids: "Raids" };
const label = (key: string) => LABELS[key] ?? key.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase());

/** The KOBA Score (one across every game) and up to four other stats: K/D when kills and deaths are reported. */
function KobaScore({ stats }: { stats: Record<string, number> }) {
  const extra: [string, string][] = [["Level", n(Math.max(1, stats.level ?? 1))]];
  if (stats.kills !== undefined && stats.deaths !== undefined) extra.push(["K/D", (stats.deaths ? stats.kills / stats.deaths : stats.kills).toFixed(2)]);
  for (const [key, value] of Object.entries(stats)) {
    if (extra.length >= 4) break;
    if (["score", "level", "kills", "deaths", "exp"].includes(key) || !value) continue;
    extra.push([label(key), n(value)]);
  }
  return (
    <div className="rv-pub__score" aria-label="KOBA Score">
      <div>
        <span className="rv-pub__label">KOBA Score</span>
        <span className="rv-pub__big"><Big>{n(stats.score ?? 0)}</Big></span>
      </div>
      <dl className="rv-pub__stats">
        {extra.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
    </div>
  );
}

const PLATFORM_WORD = { xbox: "Xbox", steam: "Steam", playstation: "PlayStation" } as const;

/** The newest achievements from every connected platform, rarest marked. */
function RecentAchievements({ list, platforms }: { list: NonNullable<PublicPlayer["achievements"]>["recent"]; platforms: NonNullable<PublicPlayer["achievements"]>["platforms"] }) {
  return (
    <section className="rv-pub__ach" aria-label="Recent achievements">
      <p className="rv-pub__label">Recent achievements</p>
      <p className="rv-pub__achsum">
        {platforms.map((p) => (
          <span key={p.platform} className="rv-pub__achplat">
            <PlatformIcon platform={p.platform} className="size-4 text-white" /> {PLATFORM_WORD[p.platform]} · {n(p.unlocked)} unlocked
          </span>
        ))}
      </p>
      <ul>
        {list.slice(0, 6).map((a) => (
          <li key={`${a.platform}-${a.game}-${a.name}`}>
            {a.icon ? <img src={a.icon} alt="" width={40} height={40} loading="lazy" /> : <span className="rv-pub__achicon" aria-hidden><PlatformIcon platform={a.platform} className="size-5 text-white" /></span>}
            <div>
              <strong>{a.name}</strong>
              <span><PlatformIcon platform={a.platform} className="inline size-3 text-white align-[-1px]" /> {a.game} · {PLATFORM_WORD[a.platform]}{a.rarity !== undefined && a.rarity < 10 ? ` · ${a.rarity < 1 ? "<1" : a.rarity.toFixed(1)}% of players` : ""}</span>
            </div>
            <em>+{n(a.points)}</em>
          </li>
        ))}
      </ul>
    </section>
  );
}
