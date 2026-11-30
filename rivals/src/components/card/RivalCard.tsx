"use client";

import { Play } from "lucide-react";
import type { Player } from "@/lib/types";
import { PLATFORM_LABEL } from "@/lib/brackets";
import { PlatformIcon } from "../brand-icons";
import { Avatar } from "../Avatar";
import { flagOf, Hud, StatGrid, StatTile } from "./Card";

/** 1,842 */
export const num = (n: number) => n.toLocaleString("en-US");

export const kdOf = (player: Player) => (player.deaths ? player.kills / player.deaths : player.kills);

/** The head of a player card: platform, avatar with online dot, name and the level, EXP, region and flag. */
export function RivalHead({ player, sponsoredBy, onProfile }: { player: Player; sponsoredBy?: string; onProfile?: () => void }) {
  return (
    <div className="rv-card__head">
      <span className="rv-mini rv-mini--l" title={PLATFORM_LABEL[player.platform]}>
        <PlatformIcon platform={player.platform} className="size-[18px] text-white" />
      </span>
      {sponsoredBy ? <span className="rv-sponsor">Sponsored · {sponsoredBy}</span> : null}
      {onProfile ? (
        <button type="button" className="rv-mini rv-mini--r" onClick={onProfile} aria-label={`Open ${player.name}'s profile`}>
          <Play className="size-[18px] fill-current" aria-hidden />
        </button>
      ) : null}
      <div className="rv-ring">
        <span className="rv-ring__in">
          <Avatar name={player.name} src={player.avatar} size={72} />
        </span>
        <span className={`rv-online${player.online ? " is-on" : ""}`} title={player.online ? "Online" : "Offline"} />
      </div>
      <p className="rv-name">{player.name}</p>
      <p className="rv-meta">
        <span>LVL <b>{player.level}</b></span>
        <span>EXP <b>{num(player.exp)}</b></span>
        <span>{player.region}</span>
        <span className="rv-flag" title={player.country} role="img" aria-label={`Country ${player.country}`}>
          {flagOf(player.country)}
        </span>
      </p>
      {player.tags.length ? <p className="rv-tagline">{player.tags.slice(0, 3).join(" · ")}</p> : null}
    </div>
  );
}

/** The full matchmaking card: head plus eight stat tiles. */
export function RivalCard({ player, sponsoredBy, onProfile }: { player: Player; sponsoredBy?: string; onProfile?: () => void }) {
  return (
    <Hud as="article" className="rv-card" aria-label={`${player.name}, ${PLATFORM_LABEL[player.platform]} player`}>
      <RivalHead player={player} sponsoredBy={sponsoredBy} onProfile={onProfile} />
      <StatGrid>
        <StatTile label="Kills" value={num(player.kills)} />
        <StatTile label="Deaths" value={num(player.deaths)} />
        <StatTile label="K/D" value={kdOf(player).toFixed(2)} highlight />
        <StatTile label="Rivals Score" value={num(player.score)} highlight />
        <StatTile label="Wipes Played" value={num(player.wipes)} />
        <StatTile label="Raids" value={num(player.raids)} />
        <StatTile label="Play Time" value={`${num(player.hours)}h`} />
        <StatTile label="Group" value={player.groupSize} />
      </StatGrid>
    </Hud>
  );
}
