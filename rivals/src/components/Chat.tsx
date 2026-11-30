"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronLeft, MoreHorizontal, Send } from "lucide-react";
import type { Player } from "@/lib/types";
import { api } from "@/lib/api";
import { Avatar } from "./Avatar";
import { Sheet } from "./Sheet";

type Message = { id: string; text: string; at: number; mine: boolean };

const REASONS = ["Harassment or hate", "Cheating", "Scam or spam", "Fake profile", "Underage", "Other"];

function clock(at: number) {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** A one-to-one chat with a match. New messages are checked every few seconds while it is open. */
export function ChatScreen({ matchId, player, onBack, onProfile, onClosed }: { matchId: string; player: Player; onBack: () => void; onProfile: () => void; onClosed: (text: string) => void }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const res = await api<{ messages: Message[] }>(`/api/rivals/matches/${matchId}/messages`);
      if (!live) return;
      if (res.ok) setMessages(res.messages);
      else onClosed(res.error);
    };
    load();
    const timer = window.setInterval(load, 4000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [matchId, onClosed]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages?.length]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText("");
    setError("");
    const res = await api<{ message: Message }>(`/api/rivals/matches/${matchId}/messages`, { text: body });
    if (!res.ok) {
      setText(body);
      return setError(res.error);
    }
    setMessages((m) => [...(m ?? []), res.message]);
  };

  return (
    <section className="rv-screen rv-chat" aria-label={`Chat with ${player.name}`}>
      <header className="rv-chat__top">
        <button type="button" className="rv-top__btn" onClick={onBack} aria-label="Back">
          <ChevronLeft className="size-7" />
        </button>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={onProfile}>
          <Avatar name={player.name} src={player.avatar} size={36} />
          <span className="min-w-0">
            <span className="block truncate text-[15.5px] font-semibold text-white">{player.name}</span>
            <span className="block text-[12px] text-[#8e8e93]">{player.online ? "Online" : `${player.region} · ${player.groupSize}`}</span>
          </span>
        </button>
        <button type="button" className="rv-top__btn" onClick={() => setMenu(true)} aria-label="Chat options">
          <MoreHorizontal className="size-6" />
        </button>
      </header>
      <div ref={list} className="rv-chat__list" aria-live="polite">
        {messages === null ? <p className="rv-chat__hint">Loading…</p> : null}
        {messages?.length === 0 ? <p className="rv-chat__hint">You matched with {player.name}. Say hi and plan your next wipe.</p> : null}
        {messages?.map((m) => (
          <div key={m.id} className={`rv-bubble${m.mine ? " is-mine" : ""}`}>
            <p>{m.text}</p>
            <time>{clock(m.at)}</time>
          </div>
        ))}
      </div>
      {error ? <p className="rv-error px-4 pb-1">{error}</p> : null}
      <form className="rv-chat__send" onSubmit={send}>
        <span className="rv-input flex-1">
          <input value={text} onChange={(e) => setText(e.target.value.slice(0, 500))} placeholder="Message" aria-label="Message" enterKeyHint="send" />
        </span>
        <button type="submit" className="rv-chat__go" disabled={!text.trim()} aria-label="Send">
          <Send className="size-5" />
        </button>
      </form>

      {menu ? (
        <Sheet title={player.name} kicker="CHAT" onClose={() => setMenu(false)}>
          <div className="rv-group mt-4">
            <button type="button" className="rv-row-item" onClick={() => { setMenu(false); onProfile(); }}>View profile</button>
            <button type="button" className="rv-row-item" onClick={async () => {
              const res = await api(`/api/rivals/matches/${matchId}/unmatch`, {});
              setMenu(false);
              if (res.ok) onClosed(`You unmatched ${player.name}.`);
              else setError(res.error);
            }}>Unmatch</button>
            <button type="button" className="rv-row-item text-rv-red" onClick={() => { setMenu(false); setReport(true); }}>Report {player.name}</button>
          </div>
        </Sheet>
      ) : null}
      {report ? <ReportSheet player={player} onClose={() => setReport(false)} onDone={() => onClosed(`Thanks. ${player.name} was reported and blocked.`)} /> : null}
    </section>
  );
}

/** Report a player to KOBA staff. Reporting also blocks them. */
export function ReportSheet({ player, onClose, onDone }: { player: Player; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!reason) return setError("Choose a reason.");
    setBusy(true);
    const res = await api("/api/rivals/report", { id: player.id, reason, detail });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone();
  };
  return (
    <Sheet title={`Report ${player.name}`} kicker="REPORT" onClose={onClose}>
      <p className="mt-3 text-[13.5px] text-[#a1a1aa]">KOBA staff review every report. {player.name} is blocked straight away and won&apos;t see you again.</p>
      <div className="mt-4 grid gap-1.5">
        {REASONS.map((r) => (
          <button key={r} type="button" className={`rv-tag !rounded-xl !px-3 !py-2.5 text-left${reason === r ? " is-active" : ""}`} onClick={() => setReason(r)} aria-pressed={reason === r}>
            {r}
          </button>
        ))}
      </div>
      <label className="rv-input rv-input--area mt-3">
        <textarea value={detail} onChange={(e) => setDetail(e.target.value.slice(0, 500))} rows={3} placeholder="What happened? (optional)" aria-label="Details" />
      </label>
      {error ? <p className="rv-error mt-2">{error}</p> : null}
      <button type="button" className="rv-fbtn rv-fbtn--red mt-4" onClick={submit} disabled={busy}>
        <span className="rv-fbtn__in">{busy ? "Sending…" : "Report and block"}</span>
      </button>
    </Sheet>
  );
}
