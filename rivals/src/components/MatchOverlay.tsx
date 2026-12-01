"use client";

import { Big } from "./Big";
import { useEffect, useRef } from "react";
import type { Player } from "@/lib/types";
import { Hud, StatTile } from "./card/Card";
import { kdOf, num, RivalHead } from "./card/RivalCard";

/** "It's a Match": both players chose each other. */
export function MatchOverlay({ rival, onChat, onProfile, onClose }: { rival: Player; onChat: () => void; onProfile: () => void; onClose: () => void }) {
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    primary.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="rv-match" role="dialog" aria-modal="true" aria-labelledby="match-title">
      <div className="rv-match__inner">
        <p className="rv-match__its">IT&apos;S A</p>
        <h2 id="match-title" className="rv-match__title" aria-label="Match"><Big>MATCH!</Big></h2>
        <div className="rv-match__card">
          <Hud className="rv-card">
            <RivalHead player={rival} onProfile={onProfile} />
            <dl className="rv-card__stats">
            <StatTile label="K/D" value={kdOf(rival).toFixed(2)} highlight />
            <StatTile label="Play Time" value={`${num(rival.hours)}h`} />
            </dl>
          </Hud>
        </div>
        <div className="mt-auto grid gap-3 pt-10">
          <button type="button" className="rv-fbtn rv-fbtn--white" onClick={onProfile}>
            <span className="rv-fbtn__in">
              Show Profile
            </span>
          </button>
          <button ref={primary} type="button" className="rv-fbtn rv-fbtn--red" onClick={onChat}>
            <span className="rv-fbtn__in">Start Chatting</span>
          </button>
          <button type="button" className="mt-1 py-2 text-[13px] text-white/50 hover:text-white" onClick={onClose}>
            Keep swiping
          </button>
        </div>
      </div>
    </div>
  );
}
