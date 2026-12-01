"use client";

import type { Player } from "@/lib/types";
import { PlatformIcon } from "./brand-icons";
import { Avatar } from "./Avatar";
import { Hud } from "./card/Card";

/** A squad post: a player looking for more players for a game, for a few hours. */
export type Squad = { id: string; text: string; slots: number; game: string; expiresAt: number; poster: Player };

const left = (at: number, now: number) => {
  const minutes = Math.max(0, Math.round((at - now) / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m left` : `${minutes}m left`;
};

/** Squads, laid out like the app: who posted, the game, time left, how many players they need, and Ask to join. */
export function SquadList({ squads, now, onJoin, onStart }: { squads: Squad[]; now: number; onJoin: (squad: Squad) => void; onStart: () => void }) {
  return (
    <div className="rv-squads">
      <button type="button" className="rv-fbtn rv-fbtn--red" onClick={onStart}>
        <span className="rv-fbtn__in">Start a squad</span>
      </button>
      {squads.map((squad) => (
        <Hud key={squad.id} as="article" className="rv-squad" aria-label={`${squad.poster.name}'s squad`}>
          <div className="rv-squad__head">
            <span className="rv-squad__photo"><Avatar name={squad.poster.name} src={squad.poster.avatar} size={44} /></span>
            <div className="min-w-0 flex-1">
              <p className="rv-squad__name">
                <PlatformIcon platform={squad.poster.platform} className="size-3.5 text-white" />
                {squad.poster.name}
              </p>
              <p className="rv-squad__meta">{squad.game} · {squad.poster.region} · {left(squad.expiresAt, now)}</p>
            </div>
            <span className="rv-squad__needs">Needs {squad.slots}</span>
          </div>
          <p className="rv-squad__text">{squad.text}</p>
          <button type="button" className="rv-fbtn rv-fbtn--green rv-fbtn--sm" onClick={() => onJoin(squad)}>
            <span className="rv-fbtn__in">Ask to join</span>
          </button>
        </Hud>
      ))}
    </div>
  );
}
