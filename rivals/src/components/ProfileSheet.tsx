"use client";

import { MapPin } from "lucide-react";
import type { Player } from "@/lib/types";
import { bracketOf } from "@/lib/brackets";
import { SocialSlots, TagRow } from "./card/Card";
import { RivalCard } from "./card/RivalCard";
import { Sheet } from "./Sheet";

/** A player's full profile: card, bio, playstyle tags and links. */
export function ProfileSheet({ player, onClose, action, onReport }: { player: Player; onClose: () => void; action?: { label: string; run: () => void }; onReport?: () => void }) {
  const bracket = bracketOf(player.score);
  return (
    <Sheet title={player.name} kicker="PROFILE" onClose={onClose}>
      <div className="mt-4">
        <RivalCard player={player} />
      </div>
      <p className="mt-4 flex items-center gap-2 text-[12.5px] text-white/55">
        <MapPin className="size-3.5" aria-hidden />
        {player.region}
        <span aria-hidden>·</span>
        <span style={{ color: bracket.color }}>{bracket.label} bracket</span>
      </p>
      {player.bio ? <p className="mt-2 text-[14px] leading-relaxed text-white/80">{player.bio}</p> : null}
      <p className="rv-label">Playstyle</p>
      <TagRow tags={player.tags} />
      <p className="rv-label">Links</p>
      <SocialSlots socials={player.socials} owner={player.name} />
      {action ? (
        <button type="button" className="rv-fbtn rv-fbtn--red mt-6" onClick={action.run}>
          <span className="rv-fbtn__in">{action.label}</span>
        </button>
      ) : null}
      {onReport ? (
        <button type="button" className="mt-4 w-full py-2 text-center text-[13.5px] text-[#8e8e93] hover:text-white" onClick={onReport}>
          Report {player.name}
        </button>
      ) : null}
    </Sheet>
  );
}
