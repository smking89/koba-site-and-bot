"use client";

import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";
import type { SocialKey, Socials } from "@/lib/types";
import { SOCIAL_COLOR, SOCIAL_LABEL, SocialIcon } from "../brand-icons";

// The HUD pieces every KOBA Rivals screen is built from: the chamfered frame, stat tiles, tags and the five social slots.

/** The one container a card gets: flat surface, 1px border, rounded corners. */
export function Hud({ as: Tag = "div", className = "", inner = "", children, ...rest }: { as?: ElementType; className?: string; inner?: string; ticks?: boolean; children: ReactNode } & Record<string, unknown>) {
  delete rest.ticks;
  return (
    <Tag className={`hud ${className}`} {...rest}>
      <div className={`hud__in ${inner}`}>{children}</div>
    </Tag>
  );
}

/** A number that flashes when it changes (live player counts, queue). */
export function LiveNumber({ value, format = String }: { value: number; format?: (n: number) => string }) {
  const previous = useRef(value);
  const [flash, setFlash] = useState<"" | "up" | "down">("");
  useEffect(() => {
    if (value === previous.current) return;
    setFlash(value > previous.current ? "up" : "down");
    previous.current = value;
    const timer = setTimeout(() => setFlash(""), 900);
    return () => clearTimeout(timer);
  }, [value]);
  return <span className={`rv-live${flash ? ` rv-live--${flash}` : ""}`}>{format(value)}</span>;
}

export function StatGrid({ children, className = "rv-card__stats" }: { children: ReactNode; className?: string }) {
  return <dl className={className}>{children}</dl>;
}

/** A stat as plain type: grey label, white number. `key` stats (the ones players decide on) are red and a little larger. */
export function StatTile({ label, value, highlight = false }: { label: string; value: ReactNode; highlight?: boolean }) {
  return (
    <div className={`rv-stat${highlight ? " rv-stat--key" : ""}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function TagRow({ tags, hash = false, active, onTag }: { tags: string[]; hash?: boolean; active?: string; onTag?: (tag: string) => void }) {
  if (!tags.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={hash ? "Hashtags" : "Playstyle"}>
      {tags.map((tag) => (
        <li key={tag}>
          {onTag ? (
            <button type="button" className={`rv-tag${active === tag ? " is-active" : ""}`} onClick={() => onTag(tag)} aria-pressed={active === tag}>
              {hash ? `#${tag}` : tag}
            </button>
          ) : (
            <span className="rv-tag">{hash ? `#${tag}` : tag}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

const SLOTS: SocialKey[] = ["discord", "kick", "twitch", "youtube", "website"];

/** Always the same five slots. Set links are coloured and clickable; missing ones stay grey and disabled. */
export function SocialSlots({ socials, owner }: { socials: Socials; owner: string }) {
  return (
    <ul className="flex items-center gap-1.5" aria-label={`${owner} links`}>
      {SLOTS.map((key) => {
        const href = socials[key];
        return (
          <li key={key}>
            {href ? (
              <a className="rv-social" href={href} target="_blank" rel="noopener noreferrer" style={{ color: SOCIAL_COLOR[key] }} aria-label={`${owner} on ${SOCIAL_LABEL[key]}`} title={SOCIAL_LABEL[key]}>
                <SocialIcon name={key} className="size-4" />
              </a>
            ) : (
              <span className="rv-social is-empty" aria-label={`No ${SOCIAL_LABEL[key]} link`} title={`No ${SOCIAL_LABEL[key]} link`} role="img">
                <SocialIcon name={key} className="size-4" />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** 🇺🇸 from "US". */
export function flagOf(country: string) {
  const code = country.toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
