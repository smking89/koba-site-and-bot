"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, RotateCcw, X } from "lucide-react";

type Decision = "yes" | "no";

const THRESHOLD = 100;

export type SwipeDeckProps<T> = {
  entries: T[];
  keyOf: (entry: T) => string;
  nameOf: (entry: T) => string;
  /** The card for an entry. `top` is false for the cards stacked behind. */
  render: (entry: T, top: boolean) => ReactNode;
  onDecide: (entry: T, decision: Decision) => void;
  /** Words for the stamps and button labels, e.g. MATCH / PASS or JOIN / SKIP. */
  yesLabel: string;
  noLabel: string;
  /** A link under the card ("See Full Profile"). */
  more?: { label: string; open: (entry: T) => void };
  empty: { title: string; text: string; onReset: () => void; resetLabel?: string };
};

/** One card at a time: drag right (or tap ✓) for yes, drag left (or tap ✕) for no. */
export function SwipeDeck<T>({ entries, keyOf, nameOf, render, onDecide, yesLabel, noLabel, more, empty }: SwipeDeckProps<T>) {
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [out, setOut] = useState<Decision | null>(null);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const deck = useRef<HTMLDivElement>(null);
  const top = entries[0];

  const decide = (decision: Decision) => {
    if (top === undefined || out) return;
    setOut(decision);
    window.setTimeout(() => {
      onDecide(top, decision);
      setOut(null);
      setDrag({ x: 0, y: 0, active: false });
    }, 300);
  };

  // Arrow keys work while the deck has focus.
  useEffect(() => {
    const node = deck.current;
    if (!node) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") decide("yes");
      if (event.key === "ArrowLeft") decide("no");
    };
    node.addEventListener("keydown", onKey);
    return () => node.removeEventListener("keydown", onKey);
  });

  if (top === undefined) {
    return (
      <div className="rv-page">
        <div className="rv-empty">
          <p className="font-pixel text-[15px] text-white">{empty.title}</p>
          <p className="mt-1 text-[13px] text-white/55">{empty.text}</p>
          <button type="button" className="rv-fbtn rv-fbtn--white rv-fbtn--sm rv-fbtn--inline mt-5" onClick={empty.onReset}>
            <span className="rv-fbtn__in">
              <RotateCcw className="size-4" aria-hidden />
              {empty.resetLabel ?? "Start over"}
            </span>
          </button>
        </div>
      </div>
    );
  }

  const x = out === "yes" ? 520 : out === "no" ? -520 : drag.x;
  const y = out ? drag.y + 40 : drag.y;
  const rotate = x / 18;
  const lean = Math.max(-1, Math.min(1, drag.x / THRESHOLD));
  const name = nameOf(top);

  return (
    <div ref={deck} tabIndex={-1} className="outline-none">
      <div className="rv-deck">
        {entries.slice(1, 3).map((entry, index) => (
          <div key={keyOf(entry)} className={`rv-deck__ghost rv-deck__ghost--${index + 1}`} aria-hidden>
            {render(entry, false)}
          </div>
        ))}
        <div
          key={keyOf(top)}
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
            if (drag.x > THRESHOLD) decide("yes");
            else if (drag.x < -THRESHOLD) decide("no");
            else setDrag({ x: 0, y: 0, active: false });
          }}
          onPointerCancel={() => {
            start.current = null;
            setDrag({ x: 0, y: 0, active: false });
          }}
        >
          <span className="rv-stamp rv-stamp--match" style={{ opacity: out === "yes" ? 1 : Math.max(0, lean) }} aria-hidden>{yesLabel}</span>
          <span className="rv-stamp rv-stamp--pass" style={{ opacity: out === "no" ? 1 : Math.max(0, -lean) }} aria-hidden>{noLabel}</span>
          {render(top, true)}
        </div>
      </div>
      {more ? (
        <div className="flex px-[18px]">
          <button type="button" className="rv-fullstats" onClick={() => more.open(top)}>
            {more.label} <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
      <div className="rv-actions">
        <button type="button" className="rv-round rv-round--pass" onClick={() => decide("no")} disabled={Boolean(out)} aria-label={`${noLabel.charAt(0)}${noLabel.slice(1).toLowerCase()} ${name}`}>
          <X className="size-7" strokeWidth={2.6} aria-hidden />
        </button>
        <button type="button" className="rv-round rv-round--match" onClick={() => decide("yes")} disabled={Boolean(out)} aria-label={`${yesLabel.charAt(0)}${yesLabel.slice(1).toLowerCase()} ${name}`}>
          <Check className="size-7" strokeWidth={2.6} aria-hidden />
        </button>
      </div>
    </div>
  );
}
