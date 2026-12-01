"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, MessageCircle, RotateCcw, Search, Settings as Settings2, SlidersHorizontal, UserPlus, X } from "lucide-react";
import { NavIcon, type NavIconName } from "./NavIcon";
import type { FamilyFilter, Mode, Player, Server, Sponsored } from "@/lib/types";
import { familyOf } from "@/lib/brackets";
import { ME, MOCK_NOW, PLAYERS, SERVERS, SPONSORED_PLAYERS, SPONSORED_SERVERS } from "@/data/mock";
import { RivalCard } from "./card/RivalCard";
import { ServerCard } from "./card/ServerCard";
import { SwipeDeck } from "./SwipeDeck";
import { MatchOverlay } from "./MatchOverlay";
import { JoinSheet } from "./JoinSheet";
import { ProfileSheet } from "./ProfileSheet";
import { Avatar } from "./Avatar";
import { ChatScreen, ReportSheet } from "./Chat";
import { ProfileForm } from "./account/ProfileForm";
import { Settings } from "./account/Settings";
import { api, REGION_LABEL, type Me } from "@/lib/api";
import { Sheet } from "./Sheet";

type Tab = "friends" | "match" | "chats" | "profile";
type ServerSort = "wipe" | "players" | "queue";
type MatchItem = { id: string; at: number; player: Player; last: { text: string; at: number; mine: boolean } | null; unread: number };
type Matches = { matches: MatchItem[]; sent: Player[]; unread: number };

const SPONSOR_AT = 3;
/** Where the tab bar's top line crosses each 56px icon (pixels from the icon's top), measured in the browser. */
const TAB_EDGE = 19;

const TABS: { id: Tab; label: string; title: string; icon: NavIconName }[] = [
  { id: "friends", label: "Friends", title: "Friends", icon: "friends" },
  { id: "match", label: "Match", title: "Matchmaking", icon: "match" },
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

/** Preview only: sample servers' numbers drift a little so the cards feel alive. */
function useDriftingServers<T extends Server>(initial: T[], on: boolean) {
  const [servers, setServers] = useState(initial);
  useEffect(() => {
    if (!on || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      setServers((list) =>
        list.map((server) => {
          if (Math.random() > 0.45 || server.players === undefined) return server;
          const players = Math.min(server.maxPlayers, Math.max(0, server.players + Math.round((Math.random() - 0.45) * 4)));
          const queue = players >= server.maxPlayers - 2 ? Math.max(0, (server.queue ?? 0) + Math.round((Math.random() - 0.4) * 3)) : Math.max(0, (server.queue ?? 0) - 1);
          const fps = Math.min(64, Math.max(30, (server.fps ?? 60) + Math.round((Math.random() - 0.5) * 4)));
          return { ...server, players, queue, fps };
        }),
      );
    }, 3500);
    return () => clearInterval(timer);
  }, [on]);
  return servers;
}

/** The clock for countdowns: real time when signed in, a fixed sample time in the preview. */
function useNow(live: boolean) {
  const [now, setNow] = useState(MOCK_NOW);
  useEffect(() => {
    const started = Date.now();
    const base = live ? started : MOCK_NOW;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the static HTML uses the sample time; switch to the real clock after mount
    setNow(base);
    const timer = setInterval(() => setNow(base + (Date.now() - started)), 1000);
    return () => clearInterval(timer);
  }, [live]);
  return now;
}

/** The signed-in player as a card (or the sample player in the preview). */
function playerFromMe(me: Me | null): Player {
  if (!me?.profile) return ME;
  const p = me.profile;
  return {
    id: "me", name: p.gamertag, platform: p.platform, online: p.showOnline, bio: p.bio, hours: me.stats.hours, kills: me.stats.kills, deaths: me.stats.deaths,
    wipes: me.stats.wipes, raids: me.stats.raids, exp: me.stats.exp, country: p.country, groupSize: p.groupSize, score: me.stats.score, level: me.stats.level,
    region: REGION_LABEL[p.region], tags: p.tags, socials: p.socials, avatar: me.account.avatar || undefined,
  };
}

function ago(at: number, now: number) {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

/**
 * KOBA Rivals. Signed in (`me`), everything is real: players to swipe, matches, chats and listed servers.
 * Without `me` it is the preview, filled with sample players and servers so people can see how it works.
 */
export function RivalsApp({ me, onMe, onSignedOut, previewBanner }: { me: Me | null; onMe?: (me: Me) => void; onSignedOut?: () => void; previewBanner?: { onCreate: () => void; onExit: () => void } }) {
  const live = Boolean(me);
  const self = playerFromMe(me);
  const [screen, setScreen] = useState<"" | "edit" | "settings">("");
  const [settingsNotice, setSettingsNotice] = useState("");
  const [tab, setTab] = useState<Tab>("match");
  const [mode, setMode] = useState<Mode>("rivals");
  const [family, setFamily] = useState<FamilyFilter>("all");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [serverSort, setServerSort] = useState<ServerSort>("wipe");
  const [serverPos, setServerPos] = useState(0);
  const [match, setMatch] = useState<{ player: Player; matchId?: string } | null>(null);
  const [profile, setProfile] = useState<Player | null>(null);
  const [joining, setJoining] = useState<Server | null>(null);
  const [chat, setChat] = useState<{ matchId: string; player: Player } | null>(null);
  const [reporting, setReporting] = useState<Player | null>(null);
  const [filters, setFilters] = useState(false);
  const [notices, setNotices] = useState(false);
  const [toast, setToast] = useState("");
  const now = useNow(live);

  // Preview state: a cycling sample deck where every second ✓ is a match.
  const [pos, setPos] = useState(0);
  const [previewLikes, setPreviewLikes] = useState(0);
  const [previewMatches, setPreviewMatches] = useState<Player[]>([]);
  const [previewSent, setPreviewSent] = useState<Player[]>([]);
  const sampleServers = useDriftingServers(SERVERS, !live);
  const sponsoredServers = useDriftingServers(SPONSORED_SERVERS, !live);

  // Live state, from the KOBA API.
  const [livePlayers, setLivePlayers] = useState<Player[] | null>(null);
  const [liveServers, setLiveServers] = useState<Server[] | null>(null);
  const [liveMatches, setLiveMatches] = useState<Matches>({ matches: [], sent: [], unread: 0 });

  const say = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((current) => (current === text ? "" : current)), 2600);
  }, []);

  // Links from KOBAbot and emails: koba.games/#settings and #profile open those screens.
  useEffect(() => {
    if (!live) return;
    const hash = window.location.hash;
    const params = new URLSearchParams(window.location.search);
    const linked = params.get("linked");
    const linkError = params.get("link_error");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time deep link on arrival
    if (hash === "#settings" || hash === "#profile") setTab("profile");
    if (hash === "#settings") setScreen("settings");
    if (linked === "discord" || linked === "xbox") setSettingsNotice(`${linked === "discord" ? "Discord" : "Xbox"} is connected.`);
    else if (linkError) setSettingsNotice(linkError);
    if (hash || window.location.search) history.replaceState(null, "", window.location.pathname);
  }, [live]);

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

  const loadDeck = useCallback(async () => {
    const res = await api<{ players: Player[] }>(`/api/rivals/deck?family=${family}`);
    setLivePlayers(res.ok ? res.players : []);
  }, [family]);
  const loadServers = useCallback(async () => {
    const res = await api<{ servers: Server[] }>("/api/rivals/servers");
    setLiveServers(res.ok ? res.servers : []);
  }, []);
  const loadMatches = useCallback(async () => {
    const res = await api<Matches>("/api/rivals/matches");
    if (res.ok) setLiveMatches({ matches: res.matches, sent: res.sent, unread: res.unread });
  }, []);

  useEffect(() => {
    if (!live) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching the deck for the chosen platform
    loadDeck();
  }, [live, loadDeck]);
  useEffect(() => {
    if (!live) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load, then check for new matches and messages
    loadServers();
    loadMatches();
    const timer = window.setInterval(loadMatches, 15_000);
    return () => window.clearInterval(timer);
  }, [live, loadServers, loadMatches]);

  const q = query.trim().toLowerCase();

  const rivals = useMemo(() => {
    const source = live ? livePlayers ?? [] : PLAYERS.filter((p) => family === "all" || familyOf(p.platform) === family);
    return source.filter(
      (player) =>
        (!onlineOnly || player.online) &&
        (!tag || player.tags.includes(tag)) &&
        (!q || [player.name, player.bio, player.region, ...player.tags].some((value) => value.toLowerCase().includes(q))),
    );
  }, [live, livePlayers, family, onlineOnly, tag, q]);

  // Live: swiped players leave the deck. Preview: the sample deck cycles, with a sponsored card at a fixed spot.
  const deck = useMemo(() => {
    const ordered: { player: Player; sponsoredBy?: string }[] = rivals.map((player) => ({ player }));
    if (live || !ordered.length) return ordered;
    const ad = SPONSORED_PLAYERS.find((p) => family === "all" || familyOf(p.platform) === family);
    if (ad && ordered.length >= SPONSOR_AT) ordered.splice(SPONSOR_AT, 0, { player: ad, sponsoredBy: ad.sponsored.by });
    const start = pos % ordered.length;
    return [...ordered.slice(start), ...ordered.slice(0, start)];
  }, [live, rivals, pos, family]);

  const serverList = useMemo(() => {
    const source = live ? liveServers ?? [] : sampleServers;
    const list = source.filter(
      (server) =>
        (family === "all" || server.family === family) &&
        (!tag || server.hashtags.includes(tag)) &&
        (!q || [server.name, server.region, ...server.hashtags].some((value) => value.toLowerCase().includes(q))),
    );
    const sorters: Record<ServerSort, (a: Server, b: Server) => number> = {
      wipe: (a, b) => a.wipeAt - b.wipeAt,
      players: (a, b) => (b.players ?? 0) - (a.players ?? 0),
      queue: (a, b) => (a.queue ?? 0) - (b.queue ?? 0) || (b.players ?? 0) - (a.players ?? 0),
    };
    return [...list].sort(sorters[serverSort]);
  }, [live, liveServers, sampleServers, family, tag, q, serverSort]);
  const serverDeck = useMemo(() => {
    const ordered: Server[] = [...serverList];
    const ad = live ? undefined : sponsoredServers.find((s) => family === "all" || s.family === family);
    if (ad && ordered.length > 1) ordered.splice(1, 0, ad);
    if (!ordered.length) return ordered;
    const start = serverPos % ordered.length;
    return [...ordered.slice(start), ...ordered.slice(0, start)];
  }, [live, serverList, sponsoredServers, family, serverPos]);

  const decide = async (player: Player, like: boolean) => {
    if (!live) {
      setPos((p) => p + 1);
      if (!like) return;
      const count = previewLikes + 1;
      setPreviewLikes(count);
      if (count % 2 === 0) {
        setPreviewMatches((list) => [player, ...list.filter((p) => p.id !== player.id)]);
        setPreviewSent((list) => list.filter((p) => p.id !== player.id));
        setToast("");
        setMatch({ player });
      } else {
        setPreviewSent((list) => [player, ...list.filter((p) => p.id !== player.id)]);
        say(`Match request sent to ${player.name}.`);
      }
      return;
    }
    setLivePlayers((list) => (list ?? []).filter((p) => p.id !== player.id));
    const res = await api<{ matchId?: string }>("/api/rivals/swipe", { id: player.id, like });
    if (!res.ok) return say(res.error);
    if (res.matchId) {
      setToast("");
      setMatch({ player, matchId: res.matchId });
    } else if (like) say(`Match request sent to ${player.name}.`);
    loadMatches();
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

  const openChat = (player: Player, matchId?: string) => {
    if (!live || !matchId) return say("In the app, this opens your chat with them.");
    setChat({ matchId, player });
  };
  const closeChat = useCallback(
    (text: string) => {
      setChat(null);
      say(text);
      loadMatches();
      loadDeck();
    },
    [say, loadMatches, loadDeck],
  );

  const matchList: MatchItem[] = live ? liveMatches.matches : previewMatches.map((player) => ({ id: `preview-${player.id}`, at: now, player, last: null, unread: 0 }));
  const sentList = live ? liveMatches.sent : previewSent;
  const conversations = matchList.filter((m) => m.last);
  const unread = live ? liveMatches.unread : 0;
  const notifications = matchList.filter((m) => m.unread > 0 || now - m.at < 86_400_000);
  const matchIdFor = (player: Player) => matchList.find((m) => m.player.id === player.id)?.id;

  const tags = mode === "rivals" ? [...new Set((live ? livePlayers ?? [] : PLAYERS).flatMap((p) => p.tags))] : [...new Set(serverList.flatMap((s) => s.hashtags))];
  const filterCount = Number(onlineOnly && mode === "rivals") + Number(family !== "all") + Number(Boolean(q)) + Number(Boolean(tag));
  const current = TABS.find((t) => t.id === tab)!;
  /** The logo: back to the home tab, with every sheet and screen closed. */
  const goHome = () => {
    setScreen("");
    setMatch(null);
    setProfile(null);
    setJoining(null);
    setChat(null);
    setReporting(null);
    setFilters(false);
    setNotices(false);
    setTab("match");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="rv-app">
      {previewBanner ? (
        <div className="rv-preview">
          <span>Preview · sample players and servers</span>
          <button type="button" onClick={previewBanner.onCreate}>Get the app</button>
          <button type="button" className="rv-preview__x" onClick={previewBanner.onExit} aria-label="Close preview">
            <X className="size-4" />
          </button>
        </div>
      ) : null}
      <header className="rv-top">
        <button type="button" className="flex items-center gap-2" onClick={goHome} aria-label="KOBA Rivals home">
          <img className="rv-logo-mark" src="/assets/app/rivals-r.png" alt="" width={34} height={34} />
        </button>
        <h1 className="rv-top__title">{current.title}</h1>
        <div className="rv-top__icons">
          {tab === "friends" ? (
            <button type="button" className="rv-top__btn" onClick={invite} aria-label="Invite friends to KOBA Rivals" title="Invite friends">
              <UserPlus className="size-6" />
            </button>
          ) : null}
          {tab === "profile" && me ? (
            <button type="button" className="rv-top__btn" onClick={() => setScreen("settings")} aria-label="Settings" title="Settings">
              <Settings2 className="size-6" />
            </button>
          ) : null}
          {tab === "match" ? (
            <button type="button" className={`rv-top__btn${filterCount ? " is-on" : ""}`} onClick={() => setFilters(true)} aria-label={filterCount ? `Filters, ${filterCount} on` : "Filters"} title="Filters">
              <SlidersHorizontal className="size-6" />
            </button>
          ) : null}
          <button type="button" className="rv-top__btn relative" onClick={() => setNotices(true)} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} title="Notifications">
            <Bell className="size-6" />
            {unread ? <span className="rv-tabbar__count !right-1 !top-1">{unread}</span> : null}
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
                <button type="button" className="text-rv-red underline underline-offset-2" onClick={() => { setQuery(""); setTag(""); setOnlineOnly(false); changeFamily("all"); }}>
                  Clear
                </button>
              </p>
            ) : null}
            {mode === "rivals" ? (
              live && livePlayers === null ? (
                <p className="rv-loading">Finding players…</p>
              ) : (
                <SwipeDeck
                  entries={deck}
                  keyOf={(entry) => entry.player.id}
                  nameOf={(entry) => entry.player.name}
                  render={(entry, top) => <RivalCard player={entry.player} sponsoredBy={entry.sponsoredBy} onProfile={top ? () => setProfile(entry.player) : undefined} />}
                  onDecide={(entry, decision) => decide(entry.player, decision === "yes")}
                  yesLabel="MATCH"
                  noLabel="PASS"
                  more={{ label: "See Full Profile", open: (entry) => setProfile(entry.player) }}
                  empty={
                    live
                      ? { title: "YOU'RE ALL CAUGHT UP", text: filterCount ? "Nobody else fits your filters right now." : "You've seen everyone for now. New players join every day.", onReset: loadDeck, resetLabel: "Check again" }
                      : { title: "NO MORE RIVALS", text: "Nobody fits your filters right now.", onReset: () => setPos(0) }
                  }
                />
              )
            ) : live && liveServers === null ? (
              <p className="rv-loading">Loading servers…</p>
            ) : (
              <SwipeDeck
                entries={serverDeck}
                keyOf={(server) => server.id}
                nameOf={(server) => server.name}
                render={(server, top) => <ServerCard server={server} now={now} sponsoredBy={"sponsored" in server ? (server as Sponsored<Server>).sponsored.by : undefined} onJoin={top ? setJoining : () => undefined} />}
                onDecide={(server, decision) => {
                  setServerPos((p) => p + 1);
                  if (decision === "yes") setJoining(server);
                }}
                yesLabel="JOIN"
                noLabel="SKIP"
                empty={
                  live && !(liveServers ?? []).length
                    ? { title: "NO SERVERS LISTED YET", text: "Servers appear here as owners list them. Own one? List it at koba.games/business.", onReset: loadServers, resetLabel: "Check again" }
                    : { title: "NO SERVERS", text: "Try another platform, search or tag.", onReset: () => setServerPos(0) }
                }
              />
            )}
          </>
        ) : null}

        {tab === "friends" ? (
          <div className="rv-page">
            {matchList.length ? <p className="rv-label !mt-1">Matches</p> : null}
            <div className="rv-group">
              {matchList.map((m) => (
                <PlayerRow key={m.id} player={m.player} note={m.last ? "Matched · chatting" : "Matched"} onOpen={() => setProfile(m.player)} onChat={() => openChat(m.player, live ? m.id : undefined)} />
              ))}
            </div>
            {sentList.length ? <p className="rv-label">Requests sent</p> : null}
            <div className="rv-group">
              {sentList.map((player) => (
                <PlayerRow key={player.id} player={player} note="Waiting for them" onOpen={() => setProfile(player)} />
              ))}
            </div>
            {!matchList.length && !sentList.length ? (
              <Empty title="NO FRIENDS YET" text="Swipe right on players in Matchmaking. When they match you back, they show up here." onGo={() => setTab("match")} />
            ) : null}
          </div>
        ) : null}

        {tab === "chats" ? (
          <div className="rv-page">
            {conversations.length ? (
              <div className="rv-group">
                {conversations.map((m) => (
                  <button key={m.id} type="button" className="rv-convo" onClick={() => openChat(m.player, m.id)}>
                    <Avatar name={m.player.name} src={m.player.avatar} size={48} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={`truncate text-[15px] ${m.unread ? "font-bold text-white" : "font-semibold text-white"}`}>{m.player.name}</span>
                        <span className="shrink-0 text-[12px] text-[#8e8e93]">{m.last ? ago(m.last.at, now) : ""}</span>
                      </span>
                      <span className={`block truncate text-[13.5px] ${m.unread ? "text-white" : "text-[#8e8e93]"}`}>
                        {m.last?.mine ? "You: " : ""}
                        {m.last?.text}
                      </span>
                    </span>
                    {m.unread ? <span className="rv-unread">{m.unread}</span> : null}
                  </button>
                ))}
              </div>
            ) : matchList.length ? (
              <Empty title="SAY HI" text="You have matches waiting. Open one in Friends and start the chat." onGo={() => setTab("friends")} goLabel="Go to Friends" />
            ) : (
              <Empty title="NO CHATS YET" text={live ? "Match with players to message them here." : "In the app, you message your matches here."} onGo={() => setTab("match")} />
            )}
          </div>
        ) : null}

        {tab === "profile" ? (
          <div className="rv-page">
            <RivalCard player={self} />
            {self.bio ? <p className="mt-4 text-[14px] leading-relaxed text-white/70">{self.bio}</p> : null}
            {me ? <p className="mt-3 text-[12.5px] text-[#8e8e93]">Your stats fill in once your game account is linked to a KOBA server.</p> : null}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button type="button" className="rv-fbtn rv-fbtn--white" onClick={() => (me ? setScreen("edit") : say("Create an account to edit your card."))}>
                <span className="rv-fbtn__in">Edit profile</span>
              </button>
              <button type="button" className="rv-fbtn rv-fbtn--white" onClick={() => (me ? setScreen("settings") : say("Create an account to change settings."))}>
                <span className="rv-fbtn__in">Settings</span>
              </button>
            </div>
          </div>
        ) : null}
      </main>

      <nav className="rv-tabbar" aria-label="Main">
        {TABS.map(({ id, label, icon }) => (
          <button key={id} type="button" className={tab === id ? "is-active" : ""} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}>
            <span className="rv-tabbar__icon">
              <NavIcon name={icon} active={tab === id} edge={TAB_EDGE + (tab === id ? 3 : 0)} />
              {id === "chats" && unread ? <span className="rv-tabbar__count">{unread}</span> : null}
              {id === "friends" && !live && previewMatches.length ? <span className="rv-tabbar__count">{previewMatches.length}</span> : null}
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
          {mode === "rivals" ? (
            <>
              <p className="rv-label">Players</p>
              <div className="rv-seg">
                <button type="button" className={!onlineOnly ? "is-active" : ""} onClick={() => setOnlineOnly(false)} aria-pressed={!onlineOnly}>Everyone</button>
                <button type="button" className={onlineOnly ? "is-active" : ""} onClick={() => setOnlineOnly(true)} aria-pressed={onlineOnly}>Online now</button>
              </div>
            </>
          ) : (
            <>
              <p className="rv-label">Sort</p>
              <div className="rv-seg">
                {([["wipe", "Wipe soon"], ["players", "Players"], ["queue", "No queue"]] as const).map(([value, label]) => (
                  <button key={value} type="button" className={serverSort === value ? "is-active" : ""} onClick={() => setServerSort(value)} aria-pressed={serverSort === value}>{label}</button>
                ))}
              </div>
            </>
          )}
          {tags.length ? (
            <>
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
            </>
          ) : null}
          <button type="button" className="rv-fbtn rv-fbtn--red mt-6" onClick={() => setFilters(false)}>
            <span className="rv-fbtn__in">Show {mode === "rivals" ? `${deck.length} players` : `${serverList.length} servers`}</span>
          </button>
        </Sheet>
      ) : null}

      {notices ? (
        <Sheet title="Notifications" onClose={() => setNotices(false)}>
          {notifications.length ? (
            <div className="rv-group mt-4">
              {notifications.map((m) => (
                <button key={m.id} type="button" className="rv-convo" onClick={() => { setNotices(false); openChat(m.player, live ? m.id : undefined); }}>
                  <Avatar name={m.player.name} src={m.player.avatar} size={40} />
                  <span className="min-w-0 flex-1 text-[14px] text-white">
                    {m.unread ? (
                      <><b>{m.player.name}</b> sent you {m.unread === 1 ? "a message" : `${m.unread} messages`}.</>
                    ) : (
                      <>You matched with <b>{m.player.name}</b>. Say hi!</>
                    )}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-[14px] text-[#8e8e93]">Nothing new. New matches and messages show up here.</p>
          )}
        </Sheet>
      ) : null}

      {match ? (
        <MatchOverlay
          rival={match.player}
          onClose={() => {
            setMatch(null);
            if (!live) {
              setPos(0);
              setPreviewLikes(0);
            }
          }}
          onProfile={() => setProfile(match.player)}
          onChat={() => {
            setMatch(null);
            openChat(match.player, match.matchId);
          }}
        />
      ) : null}
      {profile ? (
        <ProfileSheet
          player={profile}
          onClose={() => setProfile(null)}
          action={matchIdFor(profile) ? { label: "Message", run: () => { const p = profile; setProfile(null); openChat(p, live ? matchIdFor(p) : undefined); } } : undefined}
          onReport={live && profile.id !== "me" ? () => { const p = profile; setProfile(null); setReporting(p); } : undefined}
        />
      ) : null}
      {reporting ? (
        <ReportSheet player={reporting} onClose={() => setReporting(null)} onDone={() => { const p = reporting; setReporting(null); closeChat(`Thanks. ${p.name} was reported and blocked.`); }} />
      ) : null}
      {joining ? <JoinSheet server={joining} onClose={() => setJoining(null)} /> : null}
      {chat ? <ChatScreen matchId={chat.matchId} player={chat.player} onBack={() => { setChat(null); loadMatches(); }} onProfile={() => setProfile(chat.player)} onClosed={closeChat} /> : null}
      {me && screen === "edit" ? <ProfileForm me={me} onBack={() => setScreen("")} onSaved={(next) => { onMe?.(next); setScreen(""); say("Profile saved."); }} /> : null}
      {me && screen === "settings" ? (
        <Settings me={me} notice={settingsNotice} onBack={() => { setScreen(""); setSettingsNotice(""); }} onChanged={(next) => onMe?.(next)} onSignedOut={() => onSignedOut?.()} onEdit={() => setScreen("edit")} />
      ) : null}
      <div className={`rv-toast${toast ? " is-on" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}

function PlayerRow({ player, note, onOpen, onChat }: { player: Player; note: string; onOpen: () => void; onChat?: () => void }) {
  return (
    <div className="rv-row-item">
      <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={onOpen}>
        <span className="relative shrink-0">
          <Avatar name={player.name} src={player.avatar} size={44} />
          <span className={`rv-online !h-3 !w-3 !right-0 !bottom-0${player.online ? " is-on" : ""}`} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-white">{player.name}</span>
          <span className="block text-[12.5px] text-[#8e8e93]">
            {player.region} · {note}
          </span>
        </span>
      </button>
      {onChat ? (
        <button type="button" className="rv-icon-btn" onClick={onChat} aria-label={`Message ${player.name}`}>
          <MessageCircle className="size-5" />
        </button>
      ) : null}
    </div>
  );
}

function Empty({ title, text, onGo, goLabel = "Go to Matchmaking" }: { title: string; text: string; onGo: () => void; goLabel?: string }) {
  return (
    <div className="rv-empty">
      <p className="font-pixel text-[15px] text-white">{title}</p>
      <p className="mx-auto mt-1 max-w-[30ch] text-[13px] text-white/55">{text}</p>
      <button type="button" className="rv-fbtn rv-fbtn--red rv-fbtn--sm rv-fbtn--inline mt-5" onClick={onGo}>
        <span className="rv-fbtn__in">
          {goLabel === "Check again" ? <RotateCcw className="size-4" /> : null}
          {goLabel}
        </span>
      </button>
    </div>
  );
}
