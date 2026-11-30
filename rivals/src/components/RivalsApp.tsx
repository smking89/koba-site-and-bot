"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, ChevronRight, MessageCircle, Search, Send, SlidersHorizontal, X } from "lucide-react";
import { NavIcon, type NavIconName } from "./NavIcon";
import type { FamilyFilter, Mode, Player, Server } from "@/lib/types";
import { bracketOf, familyOf } from "@/lib/brackets";
import { ME, MOCK_NOW, NEWS, PLAYERS, SERVERS, SPONSORED_PLAYERS, SPONSORED_SERVERS } from "@/data/mock";
import { Hud } from "./card/Card";
import { RivalCard } from "./card/RivalCard";
import { ServerCard } from "./card/ServerCard";
import { SwipeDeck } from "./SwipeDeck";
import { MatchOverlay } from "./MatchOverlay";
import { JoinSheet } from "./JoinSheet";
import { ProfileSheet } from "./ProfileSheet";
import { PixelAvatar } from "./PixelAvatar";
import { Sheet } from "./Sheet";

type Tab = "news" | "friends" | "match" | "chats" | "profile";
type RivalSort = "best" | "online" | "score";
type ServerSort = "players" | "wipe" | "queue";

const SPONSOR_AT = 3;
const TABS: { id: Tab; label: string; title: string; icon: NavIconName }[] = [
  { id: "news", label: "News", title: "News", icon: "news" },
  { id: "friends", label: "Friends", title: "Friends", icon: "friends" },
  { id: "match", label: "Matchmaking", title: "Matchmaking", icon: "match" },
  { id: "chats", label: "Chats", title: "Chats", icon: "chats" },
  { id: "profile", label: "Profile", title: "Profile", icon: "profile" },
];

const storage = {
  get(key: string) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
  },
};

/** Phase 1 stand-in for live WebRCON numbers: small random changes every few seconds. */
function useLiveServers<T extends Server>(initial: T[]) {
  const [servers, setServers] = useState(initial);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      setServers((list) =>
        list.map((server) => {
          if (Math.random() > 0.45) return server;
          const players = Math.min(server.maxPlayers, Math.max(0, server.players + Math.round((Math.random() - 0.45) * 4)));
          const queue = players >= server.maxPlayers - 2 ? Math.max(0, server.queue + Math.round((Math.random() - 0.4) * 3)) : Math.max(0, server.queue - 1);
          const fps = Math.min(64, Math.max(30, server.fps + Math.round((Math.random() - 0.5) * 4)));
          return { ...server, players, queue, fps };
        }),
      );
    }, 3500);
    return () => clearInterval(timer);
  }, []);
  return servers;
}

function useNow() {
  const [now, setNow] = useState(MOCK_NOW);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setNow(MOCK_NOW + (Date.now() - started)), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function ago(at: number, now: number) {
  const hours = Math.max(1, Math.round((now - at) / 3_600_000));
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

export function RivalsApp() {
  const [tab, setTab] = useState<Tab>("match");
  const [mode, setMode] = useState<Mode>("rivals");
  const [family, setFamily] = useState<FamilyFilter>("all");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [myBracket, setMyBracket] = useState(false);
  const [rivalSort, setRivalSort] = useState<RivalSort>("best");
  const [serverSort, setServerSort] = useState<ServerSort>("players");
  // The deck cycles: ✕ or ✓ moves on to the next player, and the list starts again after the last one.
  const [pos, setPos] = useState(0);
  const [matches, setMatches] = useState(0);
  const [friends, setFriends] = useState<Player[]>([]);
  const [requests, setRequests] = useState<Player[]>([]);
  const [match, setMatch] = useState<Player | null>(null);
  const [profile, setProfile] = useState<Player | null>(null);
  const [joining, setJoining] = useState<Server | null>(null);
  const [filters, setFilters] = useState(false);
  const [toast, setToast] = useState("");
  const servers = useLiveServers(SERVERS);
  const sponsoredServers = useLiveServers(SPONSORED_SERVERS);
  const now = useNow();

  // Remember the platform and mode between visits.
  useEffect(() => {
    const savedFamily = storage.get("rivals.family");
    const savedMode = storage.get("rivals.mode");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after mount so the static HTML matches the first render
    if (savedFamily === "pc" || savedFamily === "console" || savedFamily === "all") setFamily(savedFamily);
    if (savedMode === "rivals" || savedMode === "servers") setMode(savedMode);
  }, []);
  const changeFamily = (value: FamilyFilter) => {
    setFamily(value);
    storage.set("rivals.family", value);
  };
  const changeMode = (value: Mode) => {
    setMode(value);
    setTag("");
    storage.set("rivals.mode", value);
  };

  const say = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((current) => (current === text ? "" : current)), 2600);
  }, []);

  const q = query.trim().toLowerCase();
  const myBracketId = bracketOf(ME.score).id;

  const rivals = useMemo(() => {
    const list = PLAYERS.filter(
      (player) =>
        (family === "all" || familyOf(player.platform) === family) &&
        (!onlineOnly || player.online) &&
        (!tag || player.tags.includes(tag)) &&
        (!myBracket || bracketOf(player.score).id === myBracketId) &&
        (!q || [player.name, player.bio, player.region, ...player.tags].some((value) => value.toLowerCase().includes(q))),
    );
    const sorters: Record<RivalSort, (a: Player, b: Player) => number> = {
      best: (a, b) => Math.abs(a.score - ME.score) - Math.abs(b.score - ME.score),
      online: (a, b) => Number(b.online) - Number(a.online) || b.score - a.score,
      score: (a, b) => b.score - a.score,
    };
    return [...list].sort(sorters[rivalSort]);
  }, [family, onlineOnly, tag, myBracket, myBracketId, q, rivalSort]);

  // The deck: the filtered players starting from the current card, with any sponsored card at a fixed spot.
  const deck = useMemo(() => {
    const ordered: { player: Player; sponsoredBy?: string }[] = rivals.map((player) => ({ player }));
    const ad = SPONSORED_PLAYERS.find((p) => family === "all" || familyOf(p.platform) === family);
    if (ad && ordered.length >= SPONSOR_AT) ordered.splice(SPONSOR_AT, 0, { player: ad, sponsoredBy: ad.sponsored.by });
    if (!ordered.length) return ordered;
    const start = pos % ordered.length;
    return [...ordered.slice(start), ...ordered.slice(0, start)];
  }, [rivals, pos, family]);

  const serverList = useMemo(() => {
    const list = servers.filter(
      (server) =>
        (family === "all" || server.family === family) &&
        (!tag || server.hashtags.includes(tag)) &&
        (!q || [server.name, server.region, ...server.hashtags].some((value) => value.toLowerCase().includes(q))),
    );
    const sorters: Record<ServerSort, (a: Server, b: Server) => number> = {
      players: (a, b) => b.players - a.players,
      wipe: (a, b) => a.wipeAt - b.wipeAt,
      queue: (a, b) => a.queue - b.queue || b.players - a.players,
    };
    return [...list].sort(sorters[serverSort]);
  }, [servers, family, tag, q, serverSort]);
  const serverAds = sponsoredServers.filter((ad) => family === "all" || ad.family === family);

  const decide = (player: Player, decision: "match" | "pass") => {
    setPos((p) => p + 1);
    if (decision === "pass") return;
    const count = matches + 1;
    setMatches(count);
    // Preview: every second ✓ is a mutual match.
    if (count % 2 === 0) {
      setFriends((list) => [player, ...list.filter((p) => p.id !== player.id)]);
      setRequests((list) => list.filter((p) => p.id !== player.id));
      setToast("");
      setMatch(player);
    } else {
      setRequests((list) => [player, ...list.filter((p) => p.id !== player.id)]);
      say(`Match request sent to ${player.name}.`);
    }
  };
  /** Share KOBA Rivals with the phone's share sheet, or copy the link. */
  const invite = async () => {
    const data = { title: "KOBA Rivals", text: "Find Rust teammates and servers on KOBA Rivals.", url: "https://koba.games/" };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(data.url);
        say("Invite link copied.");
      }
    } catch {
      /* share sheet closed */
    }
  };
  const keepSwiping = () => {
    setMatch(null);
    setPos(0);
    setMatches(0);
  };
  const chatSoon = (player: Player) => say(`Chat with ${player.name} arrives with KOBA Rivals chat.`);

  const tags = mode === "rivals" ? [...new Set(PLAYERS.flatMap((p) => p.tags))] : [...new Set(SERVERS.flatMap((s) => s.hashtags))];
  const filterCount = Number(onlineOnly && mode === "rivals") + Number(family !== "all") + Number(Boolean(q)) + Number(Boolean(tag)) + Number(myBracket && mode === "rivals");
  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div className="rv-app">
      <header className="rv-top">
        <button type="button" className="flex items-center gap-2" onClick={() => setTab("news")} aria-label="KOBA Rivals news">
          <img className="rv-logo-mark" src="/assets/koba-mark.png" alt="" width={34} height={34} />
        </button>
        <h1 className="rv-top__title">{current.title}</h1>
        <div className="rv-top__icons">
          {tab === "friends" ? (
            <button type="button" className="rv-top__btn" onClick={invite} aria-label="Invite friends to KOBA Rivals" title="Invite friends">
              <Send className="size-6" />
            </button>
          ) : null}
          {tab === "match" ? (
            <button type="button" className={`rv-top__btn${filterCount ? " is-on" : ""}`} onClick={() => setFilters(true)} aria-label={filterCount ? `Filters, ${filterCount} on` : "Filters"} title="Filters">
              <SlidersHorizontal className="size-6" />
            </button>
          ) : null}
          <button type="button" className="rv-top__btn" onClick={() => say("No notifications yet.")} aria-label="Notifications" title="Notifications">
            <Bell className="size-6" />
          </button>
        </div>
      </header>

      <main className="rv-main">
        {tab === "match" ? (
          <>
            <div className="rv-switch" role="tablist" aria-label="Find" data-mode={mode}>
              <span className="rv-switch__thumb" aria-hidden />
              <button type="button" role="tab" aria-selected={mode === "rivals"} onClick={() => changeMode("rivals")}>TEAMMATES</button>
              <button type="button" role="tab" aria-selected={mode === "servers"} onClick={() => changeMode("servers")}>SERVERS</button>
            </div>
            {filterCount ? (
              <p className="-mt-1.5 mb-1 flex items-center justify-center gap-2 text-[12px] text-white/50">
                {mode === "rivals" ? `${deck.length} players` : `${serverList.length} servers`}
                {tag ? <span className="text-white/80">{mode === "servers" ? "#" : ""}{tag}</span> : null}
                <button type="button" className="text-rv-red underline underline-offset-2" onClick={() => { setQuery(""); setTag(""); setMyBracket(false); setOnlineOnly(false); changeFamily("all"); }}>
                  Clear
                </button>
              </p>
            ) : null}
            {mode === "rivals" ? (
              <SwipeDeck entries={deck} onDecide={decide} onProfile={setProfile} onReset={() => setPos(0)} />
            ) : (
              <div className="rv-servers">
                {serverList.flatMap((server, index) => {
                  const card = <ServerCard key={server.id} server={server} now={now} activeTag={tag} onTag={(v) => setTag((c) => (c === v ? "" : v))} onJoin={setJoining} />;
                  const ad = index === 1 ? serverAds[0] : undefined;
                  return ad ? [card, <ServerCard key={ad.id} server={ad} now={now} sponsoredBy={ad.sponsored.by} onJoin={setJoining} />] : [card];
                })}
                {serverList.length === 0 ? (
                  <div className="rv-empty">
                    <p className="font-pixel text-[15px] text-white">NO SERVERS</p>
                    <p className="mt-1 text-[13px] text-white/55">Try another platform, search or tag.</p>
                  </div>
                ) : null}
              </div>
            )}
          </>
        ) : null}

        {tab === "news" ? (
          <div className="rv-page">
            <p className="flex items-center gap-2">
              <img className="rv-logo-word" src="/assets/koba-wordmark.png" alt="KOBA" width={80} height={40} />
              <span className="rv-kicker">RIVALS</span>
            </p>
            <p className="rv-h1 mt-2">MATCH. CHAT.<br /><span className="text-rv-red">PLAY.</span></p>
            <p className="mt-3 text-[14px] leading-relaxed text-white/65">Find teammates and servers for Rust PC and Rust Console Edition. Let&apos;s Run It!</p>
            <ul className="mt-6 grid gap-3">
              {NEWS.map((item) => (
                <li key={item.id}>
                  <Hud className="rv-news" inner="p-4">
                    <p className="flex items-center justify-between text-[10.5px]">
                      <span className="rv-kicker !text-[10px]">{item.kicker}</span>
                      <span className="text-white/40">{ago(item.at, now)}</span>
                    </p>
                    <h2 className="mt-2 text-[16px] font-semibold text-white">{item.title}</h2>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-white/65">{item.text}</p>
                  </Hud>
                </li>
              ))}
            </ul>
            <a href="/business" className="rv-fbtn rv-fbtn--white mt-6">
              <span className="rv-fbtn__in justify-between">
                <span>Own a server? List it on KOBA Rivals</span>
                <ChevronRight className="size-4" aria-hidden />
              </span>
            </a>
          </div>
        ) : null}

        {tab === "friends" ? (
          <div className="rv-page">
            {friends.length ? <p className="rv-label !mt-1">Matches</p> : null}
            <ul className="grid gap-2.5">
              {friends.map((player) => (
                <li key={player.id}>
                  <PlayerRow player={player} note="Matched" onOpen={() => setProfile(player)} onChat={() => chatSoon(player)} />
                </li>
              ))}
            </ul>
            {requests.length ? <p className="rv-label">Requests sent</p> : null}
            <ul className="grid gap-2.5">
              {requests.map((player) => (
                <li key={player.id}>
                  <PlayerRow player={player} note="Waiting for them" onOpen={() => setProfile(player)} />
                </li>
              ))}
            </ul>
            {!friends.length && !requests.length ? (
              <Empty title="NO FRIENDS YET" text="Swipe right on players in Matchmaking. When they match you back, they show up here." onGo={() => setTab("match")} />
            ) : null}
          </div>
        ) : null}

        {tab === "chats" ? (
          <div className="rv-page">
            <Empty title="CHATS ARE COMING" text="Message your matches, with GIFs and stickers. For now, find your next teammate." onGo={() => setTab("match")} />
          </div>
        ) : null}

        {tab === "profile" ? (
          <div className="rv-page">
            <RivalCard player={ME} />
            <p className="mt-4 text-[14px] leading-relaxed text-white/70">{ME.bio}</p>
            <div className="mt-6 grid gap-3">
              <button type="button" className="rv-fbtn rv-fbtn--white" onClick={() => say("Profile editing arrives with KOBA Rivals accounts.")}>
                <span className="rv-fbtn__in">Edit Profile</span>
              </button>
              <a href="/business" className="rv-fbtn rv-fbtn--white">
                <span className="rv-fbtn__in justify-between">
                  <span>KOBA Rivals for server owners</span>
                  <ChevronRight className="size-4" aria-hidden />
                </span>
              </a>
            </div>
            <p className="mt-6 flex justify-center gap-4 text-[12px] text-white/45">
              <a href="/terms" className="hover:text-white">Terms</a>
              <a href="/privacy" className="hover:text-white">Privacy</a>
              <a href="/coc" className="hover:text-white">Code of Conduct</a>
            </p>
          </div>
        ) : null}
      </main>

      <nav className="rv-tabbar" aria-label="Main">
        {TABS.map(({ id, label, icon }) => (
          <button key={id} type="button" className={tab === id ? "is-active" : ""} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}>
            <span className="rv-tabbar__icon">
              <NavIcon name={icon} active={tab === id} className="size-6" />
              {id === "friends" && friends.length ? <span className="rv-tabbar__count">{friends.length}</span> : null}
            </span>
            {label}
          </button>
        ))}
      </nav>

      {filters ? (
        <Sheet title="FILTERS" kicker={mode === "rivals" ? "TEAMMATES" : "SERVERS"} onClose={() => setFilters(false)}>
          <p className="rv-label">Platform</p>
          <div className="rv-seg">
            {(["all", "pc", "console"] as const).map((value) => (
              <button key={value} type="button" className={family === value ? "is-active" : ""} onClick={() => changeFamily(value)} aria-pressed={family === value}>
                {value === "all" ? "All" : value === "pc" ? "PC" : "Console"}
              </button>
            ))}
          </div>
          <p className="rv-label">Search</p>
          <label className="rv-input">
            <Search className="size-4 text-white/45" aria-hidden />
            <span className="sr-only">Search</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={mode === "rivals" ? "Players, tags, regions" : "Servers, #tags, regions"} />
            {query ? (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
                <X className="size-4 text-white/55" />
              </button>
            ) : null}
          </label>
          <p className="rv-label">Sort</p>
          <div className="rv-seg">
            {mode === "rivals"
              ? ([["best", "Closest skill"], ["online", "Online"], ["score", "Top score"]] as const).map(([value, label]) => (
                  <button key={value} type="button" className={rivalSort === value ? "is-active" : ""} onClick={() => setRivalSort(value)} aria-pressed={rivalSort === value}>{label}</button>
                ))
              : ([["players", "Players"], ["wipe", "Wipe soon"], ["queue", "No queue"]] as const).map(([value, label]) => (
                  <button key={value} type="button" className={serverSort === value ? "is-active" : ""} onClick={() => setServerSort(value)} aria-pressed={serverSort === value}>{label}</button>
                ))}
          </div>
          {mode === "rivals" ? (
            <>
              <p className="rv-label">Players</p>
              <div className="rv-seg">
                <button type="button" className={!onlineOnly ? "is-active" : ""} onClick={() => setOnlineOnly(false)} aria-pressed={!onlineOnly}>Everyone</button>
                <button type="button" className={onlineOnly ? "is-active" : ""} onClick={() => setOnlineOnly(true)} aria-pressed={onlineOnly}>Online now</button>
              </div>
              <p className="rv-label">Skill</p>
              <div className="rv-seg">
                <button type="button" className={!myBracket ? "is-active" : ""} onClick={() => setMyBracket(false)} aria-pressed={!myBracket}>Everyone</button>
                <button type="button" className={myBracket ? "is-active" : ""} onClick={() => setMyBracket(true)} aria-pressed={myBracket}>My bracket</button>
              </div>
            </>
          ) : null}
          <p className="rv-label">{mode === "rivals" ? "Playstyle" : "Hashtags"}</p>
          <ul className="flex flex-wrap gap-1.5">
            {tags.map((value) => (
              <li key={value}>
                <button type="button" className={`rv-tag${tag === value ? " is-active" : ""}`} onClick={() => setTag((c) => (c === value ? "" : value))} aria-pressed={tag === value}>
                  {mode === "servers" ? `#${value}` : value}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="rv-fbtn rv-fbtn--red mt-6" onClick={() => setFilters(false)}>
            <span className="rv-fbtn__in">Show {mode === "rivals" ? `${deck.length} players` : `${serverList.length} servers`}</span>
          </button>
        </Sheet>
      ) : null}

      {match ? (
        <MatchOverlay
          rival={match}
          onClose={keepSwiping}
          onProfile={() => setProfile(match)}
          onChat={() => {
            setMatch(null);
            chatSoon(match);
          }}
        />
      ) : null}
      {profile ? (
        <ProfileSheet
          player={profile}
          onClose={() => setProfile(null)}
          action={friends.some((p) => p.id === profile.id) ? { label: "Start Chatting", run: () => { setProfile(null); setMatch(null); chatSoon(profile); } } : undefined}
        />
      ) : null}
      {joining ? <JoinSheet server={joining} onClose={() => setJoining(null)} /> : null}
      <div className={`rv-toast${toast ? " is-on" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}

function PlayerRow({ player, note, onOpen, onChat }: { player: Player; note: string; onOpen: () => void; onChat?: () => void }) {
  return (
    <Hud className="rv-row" inner="flex items-center gap-3 p-2.5" ticks={false}>
      <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={onOpen}>
        <span className="rv-ring shrink-0 !p-[2px]">
          <span className="rv-ring__in">
            <PixelAvatar name={player.name} size={40} />
          </span>
          <span className={`rv-online !h-2.5 !w-2.5 !right-0 !bottom-0.5${player.online ? " is-on" : ""}`} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-white">{player.name}</span>
          <span className="block text-[11.5px] text-white/50">LVL {player.level} · {note}</span>
        </span>
      </button>
      {onChat ? (
        <button type="button" className="rv-icon-btn" onClick={onChat} aria-label={`Chat with ${player.name}`}>
          <MessageCircle className="size-[18px]" />
        </button>
      ) : null}
    </Hud>
  );
}

function Empty({ title, text, onGo }: { title: string; text: string; onGo: () => void }) {
  return (
    <div className="rv-empty">
      <p className="font-pixel text-[15px] text-white">{title}</p>
      <p className="mx-auto mt-1 max-w-[30ch] text-[13px] text-white/55">{text}</p>
      <button type="button" className="rv-fbtn rv-fbtn--red rv-fbtn--sm rv-fbtn--inline mt-5" onClick={onGo}>
        <span className="rv-fbtn__in">Go to Matchmaking</span>
      </button>
    </div>
  );
}
