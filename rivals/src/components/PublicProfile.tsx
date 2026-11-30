"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { api } from "@/lib/api";
import type { Platform, SocialKey, Socials } from "@/lib/types";
import { PlatformIcon, SocialIcon } from "./brand-icons";
import { Avatar } from "./Avatar";
import { flagOf } from "./card/Card";

/** One game the player has scores in, from PlayFab: stats like score, level, kills, wins (whatever that game tracks). */
type GameScore = { id: string; name: string; stats: Record<string, number> };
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
  games: GameScore[];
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

  if (state.status === "loading") return <div className="rv-splash"><img className="rv-logo-mark" src="/assets/koba-mark.png" alt="KOBA" width={120} height={120} /></div>;

  if (state.status === "missing") {
    return (
      <main className="rv-pub rv-pub--empty">
        <Link href="/" aria-label="KOBA home"><img className="rv-logo-mark" src="/assets/koba-mark.png" alt="KOBA" width={56} height={56} /></Link>
        <h1 className="rv-pub__missing">{state.name ? `No player called @${state.name}` : "No player here"}</h1>
        <p className="text-white/60">Check the spelling, or find teammates on KOBA Rivals.</p>
        <Link className="rv-fbtn rv-fbtn--red rv-fbtn--inline mt-6" href="/"><span className="rv-fbtn__in">Open KOBA Rivals</span></Link>
      </main>
    );
  }

  const { player } = state;
  const [game, ...otherGames] = player.games;
  const links = LINKS.filter((link) => player.socials[link.key]);
  return (
    <main className="rv-pub">
      {player.avatar ? <div className="rv-pub__bg" style={{ backgroundImage: `url("${player.avatar}")` }} aria-hidden /> : null}
      <header className="rv-pub__top">
        <Link href="/" aria-label="KOBA home"><img className="rv-logo-mark" src="/assets/koba-mark.png" alt="KOBA" width={40} height={40} /></Link>
      </header>

      <div className="rv-pub__grid">
        <section className="rv-pub__who">
          <div className="rv-pub__photo">
            <Avatar name={player.name} src={player.avatar} size={148} />
            {player.online ? <span className="rv-pub__online" title="Online" /> : null}
          </div>
          <h1 className="rv-pub__name">{player.name}</h1>
          <p className="rv-pub__handle">@{player.username}</p>
          <p className="rv-pub__line">
            <PlatformIcon platform={player.platform} className="size-4 text-white" />
            {game?.name ?? "Rust"} · {player.region} {flagOf(player.country)}
          </p>
          {player.bio ? <p className="rv-pub__bio">{player.bio}</p> : null}

          {game ? <GameScores game={game} main /> : null}
          {otherGames.length ? (
            <div className="rv-pub__more">
              {otherGames.map((g) => <GameScores key={g.id} game={g} />)}
            </div>
          ) : null}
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
      <p className="rv-pub__foot">Let&apos;s Run It!</p>
    </main>
  );
}

/** The stats KOBA labels; any other stat a game tracks is shown with its own name. */
const LABELS: Record<string, string> = { level: "Level", exp: "EXP", wins: "Wins", matches: "Matches", kills: "Kills", deaths: "Deaths", hours: "Hours", wipes: "Wipes", raids: "Raids" };
const label = (key: string) => LABELS[key] ?? key.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase());

/** A game's KOBA Score and up to four other stats (K/D when the game tracks kills and deaths). */
function GameScores({ game, main = false }: { game: GameScore; main?: boolean }) {
  const s = game.stats;
  const extra: [string, string][] = [];
  if (s.level !== undefined) extra.push(["Level", n(s.level)]);
  if (s.kills !== undefined && s.deaths !== undefined) extra.push(["K/D", (s.deaths ? s.kills / s.deaths : s.kills).toFixed(2)]);
  for (const [key, value] of Object.entries(s)) {
    if (extra.length >= 4) break;
    if (["score", "level", "kills", "deaths", "exp"].includes(key)) continue;
    extra.push([label(key), n(value)]);
  }
  return (
    <div className={main ? "rv-pub__score" : "rv-pub__game"} aria-label={`${game.name} scores`}>
      <div>
        <span className="rv-pub__label">{main ? "KOBA Score" : game.name}</span>
        <span className={main ? "rv-pub__big" : "rv-pub__mid"}>{n(s.score ?? 0)}</span>
      </div>
      {extra.length || main ? (
        <dl className="rv-pub__stats">
          {(extra.length ? extra : [["Level", "1"]]).map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
