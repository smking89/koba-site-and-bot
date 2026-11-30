"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, RotateCcw, X } from "lucide-react";
import type { Player } from "@/lib/types";
import { RivalCard } from "./card/RivalCard";

type Entry = { player: Player; sponsoredBy?: string };
type Decision = "match" | "pass";

const THRESHOLD = 100;

/** One card at a time: drag right (or tap ✓) to match, drag left (or tap ✕) to pass. */
export function SwipeDeck({ entries, onDecide, onProfile, onReset }: { entries: Entry[]; onDecide: (player: Player, decision: Decision) => void; onProfile: (player: Player) => void; onReset: () => void }) {
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [out, setOut] = useState<Decision | null>(null);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const deck = useRef<HTMLDivElement>(null);
  const top = entries[0];

  const decide = (decision: Decision) => {
    if (!top || out) return;
    setOut(decision);
    window.setTimeout(() => {
      onDecide(top.player, decision);
      setOut(null);
      setDrag({ x: 0, y: 0, active: false });
    }, 300);
  };

  // Arrow keys work while the deck has focus.
  useEffect(() => {
    const node = deck.current;
    if (!node) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") decide("match");
      if (event.key === "ArrowLeft") decide("pass");
    };
    node.addEventListener("keydown", onKey);
    return () => node.removeEventListener("keydown", onKey);
  });

  if (!top) {
    return (
      <div className="rv-page">
        <div className="rv-empty">
          <p className="font-pixel text-[15px] text-white">NO MORE RIVALS</p>
          <p className="mt-1 text-[13px] text-white/55">You have seen everyone that fits your filters.</p>
          <button type="button" className="rv-fbtn rv-fbtn--white rv-fbtn--sm rv-fbtn--inline mt-5" onClick={onReset}>
            <span className="rv-fbtn__in">
              <RotateCcw className="size-4" aria-hidden />
              Start over
            </span>
          </button>
        </div>
      </div>
    );
  }

  const x = out === "match" ? 520 : out === "pass" ? -520 : drag.x;
  const y = out ? drag.y + 40 : drag.y;
  const rotate = x / 18;
  const lean = Math.max(-1, Math.min(1, drag.x / THRESHOLD));

  return (
    <div ref={deck} tabIndex={-1} className="outline-none">
      <div className="rv-deck">
        {entries.slice(1, 3).map((entry, index) => (
          <div key={entry.player.id} className={`rv-deck__ghost rv-deck__ghost--${index + 1}`} aria-hidden>
            <RivalCard player={entry.player} />
          </div>
        ))}
        <div
          key={top.player.id}
          className={`rv-deck__card${out ? " is-out" : drag.active ? "" : " is-settling"}`}
          style={{ transform: `translate(${x}px, ${y}px) rotate(${rotate}deg)` }}
          onPointerDown={(event) => {
            if ((event.target as HTMLElement).closest("button, a")) return;
            start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
            event.currentTarget.setPointerCapture(event.pointerId);
            setDrag({ x: 0, y: 0, active: true });
          }}
          onPointerMove={(event) => {
            if (!start.current || start.current.id !== event.pointerId) return;
            setDrag({ x: event.clientX - start.current.x, y: (event.clientY - start.current.y) * 0.3, active: true });
          }}
          onPointerUp={() => {
            start.current = null;
            if (drag.x > THRESHOLD) decide("match");
            else if (drag.x < -THRESHOLD) decide("pass");
            else setDrag({ x: 0, y: 0, active: false });
          }}
          onPointerCancel={() => {
            start.current = null;
            setDrag({ x: 0, y: 0, active: false });
          }}
        >
          <span className="rv-stamp rv-stamp--match" style={{ opacity: out === "match" ? 1 : Math.max(0, lean) }} aria-hidden>MATCH</span>
          <span className="rv-stamp rv-stamp--pass" style={{ opacity: out === "pass" ? 1 : Math.max(0, -lean) }} aria-hidden>PASS</span>
          <RivalCard player={top.player} sponsoredBy={top.sponsoredBy} onProfile={() => onProfile(top.player)} />
        </div>
      </div>
      <div className="flex px-[18px]">
        <button type="button" className="rv-fullstats" onClick={() => onProfile(top.player)}>
          See Full Profile <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
      <div className="rv-actions">
        <button type="button" className="rv-round rv-round--pass" onClick={() => decide("pass")} disabled={Boolean(out)} aria-label={`Pass on ${top.player.name}`}>
          <X className="size-7" strokeWidth={2.6} aria-hidden />
        </button>
        <button type="button" className="rv-round rv-round--match" onClick={() => decide("match")} disabled={Boolean(out)} aria-label={`Match with ${top.player.name}`}>
          <Check className="size-7" strokeWidth={2.6} aria-hidden />
        </button>
      </div>
    </div>
  );
}
