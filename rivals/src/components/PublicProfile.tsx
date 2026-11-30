"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { api } from "@/lib/api";
import type { Platform, SocialKey, Socials } from "@/lib/types";
import { PlatformIcon, SocialIcon } from "./brand-icons";
import { Avatar } from "./Avatar";
import { flagOf } from "./card/Card";

type GameScore = { id: string; name: string; score: number; level: number; exp: number; kills: number; deaths: number; wipes: number; hours: number };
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
  const game = player.games[0];
  const kd = game ? (game.deaths ? game.kills / game.deaths : game.kills) : 0;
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
            {game?.name ?? "Rust"} player · {player.region} {flagOf(player.country)}
          </p>
          {player.bio ? <p className="rv-pub__bio">{player.bio}</p> : null}

          {game ? (
            <div className="rv-pub__score" aria-label={`${game.name} score`}>
              <div>
                <span className="rv-pub__label">Rivals Score</span>
                <span className="rv-pub__big">{n(game.score)}</span>
              </div>
              <dl className="rv-pub__stats">
                <div><dt>Level</dt><dd>{game.level}</dd></div>
                <div><dt>K/D</dt><dd>{kd.toFixed(2)}</dd></div>
                <div><dt>Wipes</dt><dd>{n(game.wipes)}</dd></div>
                <div><dt>Hours</dt><dd>{n(game.hours)}</dd></div>
              </dl>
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
