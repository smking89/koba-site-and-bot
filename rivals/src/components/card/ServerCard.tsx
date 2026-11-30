"use client";

import { useEffect, useRef, useState } from "react";
import { Map as MapIcon, Play, Timer, X } from "lucide-react";
import type { Server } from "@/lib/types";
import { countdown, PLATFORM_LABEL } from "@/lib/brackets";
import { PlatformIcon } from "../brand-icons";
import { MapArt } from "../MapArt";
import { Hud, LiveNumber, SocialSlots, StatGrid, StatTile, TagRow } from "./Card";

export type ServerCardProps = {
  server: Server;
  now: number;
  sponsoredBy?: string;
  activeTag?: string;
  onTag?: (tag: string) => void;
  onJoin: (server: Server) => void;
};

/** "3h ago", "2d ago", "just now". */
function sinceWipe(at: number, now: number) {
  const hours = Math.floor((now - at) / 3_600_000);
  if (hours < 1) return "just now";
  return hours < 48 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

/** Scrolling this far (in any scroller) closes an open map. */
const SCROLL_TO_CLOSE = 36;

export function ServerCard({ server, now, sponsoredBy, activeTag, onTag, onJoin }: ServerCardProps) {
  // "View map" grows the map strip into the whole square map, and it eases back once the player scrolls.
  const [mapOpen, setMapOpen] = useState(false);
  const [mapWidth, setMapWidth] = useState(0);
  const mapBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!mapOpen || !mapBox.current) return;
    // Where every scroller around the card was when the map opened; moving one far enough closes it.
    const start = new Map<EventTarget, number>([[window, window.scrollY]]);
    for (let node = mapBox.current.parentElement; node; node = node.parentElement) start.set(node, node.scrollTop);
    const onScroll = (event: Event) => {
      const target = event.target === document ? window : event.target;
      if (!target || !start.has(target)) return;
      const now = target === window ? window.scrollY : (target as Element).scrollTop;
      if (Math.abs(now - start.get(target)!) > SCROLL_TO_CLOSE) setMapOpen(false);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [mapOpen]);
  const toggleMap = () => {
    setMapWidth(mapBox.current?.clientWidth ?? 0);
    setMapOpen((open) => !open);
  };
  const wipeSoon = server.wipeAt - now < 86_400_000;
  const wipeProgress = Math.min(1, Math.max(0, (now - server.lastWipeAt) / Math.max(1, server.wipeAt - server.lastWipeAt)));
  const platforms = server.platforms.map((platform) => PLATFORM_LABEL[platform]).join(" and ");
  return (
    <Hud as="article" className="rv-server" aria-label={`${server.name}, ${platforms} server`}>
      <div ref={mapBox} className={`rv-server__map${mapOpen ? " is-open" : ""}`} style={mapOpen && mapWidth ? { height: mapWidth } : undefined}>
        {server.mapImage ? (
          <img src={server.mapImage} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <MapArt seed={server.mapSeed} className="absolute inset-0 size-full" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f0f11] via-black/10 to-black/40" aria-hidden />
        <span className="rv-chip absolute left-3 top-3">
          {server.platforms.map((platform) => (
            <PlatformIcon key={platform} platform={platform} className="size-4 text-white" title={PLATFORM_LABEL[platform]} />
          ))}
          {server.family === "pc" ? "PC" : "Console"}
        </span>
        {sponsoredBy ? <span className="rv-sponsor">Sponsored · {sponsoredBy}</span> : null}
        <span className="rv-chip rv-chip--live absolute right-3 top-3">
          {server.players === undefined ? null : <span className="rv-dot" aria-hidden />}
          <span>
            {server.players === undefined ? (
              <>Up to {server.maxPlayers}</>
            ) : (
              <>
                <LiveNumber value={server.players} />/{server.maxPlayers} • <LiveNumber value={server.queue ?? 0} /> Queue
              </>
            )}
          </span>
        </span>
        <div className="absolute bottom-2 left-3 right-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[16px] font-semibold text-white">{server.name}</h3>
            <p className="truncate text-[11.5px] text-white/60">{server.region} · {server.mapSize} map</p>
          </div>
          {server.mapImage ? (
            <button type="button" className="rv-maplink" onClick={toggleMap} aria-expanded={mapOpen} aria-label={mapOpen ? "Hide the map" : `View the ${server.name} map`}>
              {mapOpen ? "Hide map" : "View map"}
              {mapOpen ? <X className="size-3.5" aria-hidden /> : <MapIcon className="size-3.5" aria-hidden />}
            </button>
          ) : null}
        </div>
      </div>
      <div className="grid gap-4 px-4 pb-4 pt-2">
        <div className="rv-wipe" data-soon={wipeSoon || undefined}>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Timer className="size-4" aria-hidden />
              Wiped {sinceWipe(server.lastWipeAt, now)}
            </span>
            <span>
              Next <b>{countdown(server.wipeAt, now)}</b>
            </span>
          </div>
          <div className="rv-bar" aria-hidden>
            <span style={{ width: `${Math.round(wipeProgress * 100)}%` }} />
          </div>
        </div>
        <StatGrid className="rv-stats">
          <StatTile label="Gather Rate" value={server.gather} highlight />
          <StatTile label="Wipes" value={server.wipeSchedule} />
          <StatTile label="Map Size" value={server.mapSize.toLocaleString("en-US")} />
          {server.fps === undefined ? <StatTile label="Max Players" value={server.maxPlayers.toLocaleString("en-US")} /> : <StatTile label="FPS" value={<LiveNumber value={server.fps} />} />}
        </StatGrid>
        <TagRow tags={server.hashtags.slice(0, 4)} hash active={activeTag} onTag={onTag} />
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <SocialSlots socials={server.socials} owner={server.name} />
          <button type="button" className="rv-fbtn rv-fbtn--red rv-fbtn--sm rv-fbtn--inline" onClick={() => onJoin(server)} aria-label={`Join ${server.name}`}>
            <span className="rv-fbtn__in">
              <Play className="size-4 fill-current" aria-hidden />
              Join Server
            </span>
          </button>
        </div>
      </div>
    </Hud>
  );
}
