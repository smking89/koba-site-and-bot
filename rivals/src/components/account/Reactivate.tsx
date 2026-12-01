"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { ErrorText } from "./Screen";

export type Lifecycle = { status: "active" } | { status: "deactivated" | "deleted"; closedAt: number | null; purgeAt: number | null };

const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** Signing in to a deactivated or deleted account (inside the 30-day hold) lands here first. */
export function Reactivate({ lifecycle, onDone, onSignedOut }: { lifecycle: Exclude<Lifecycle, { status: "active" }>; onDone: () => void; onSignedOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const deleted = lifecycle.status === "deleted";
  const reactivate = async () => {
    setBusy(true);
    const res = await api("/api/auth/reactivate", {});
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone();
  };
  const signOut = async () => {
    await api("/api/auth/logout", {});
    onSignedOut();
  };
  return (
    <section className="rv-welcome">
      <header className="rv-welcome__top">
        <Link href="/" aria-label="KOBA Rivals home">
          <img className="rv-logo-mark" src="/assets/app/rivals-r.png" alt="KOBA" width={34} height={34} />
        </Link>
      </header>
      <div className="rv-welcome__hero">
        <h1 className="font-pixel text-[28px] leading-tight text-white">{deleted ? "Restore your account?" : "Welcome back"}</h1>
        <p className="rv-welcome__lead">
          {deleted
            ? `You deleted this account${lifecycle.closedAt ? ` on ${day(lifecycle.closedAt)}` : ""}. It's kept until ${lifecycle.purgeAt ? day(lifecycle.purgeAt) : "30 days after that"}, then removed for good. Restore it to get your card, chats and server pages back.`
            : "Your account is deactivated, so your card, chats and server pages are hidden. Reactivate to pick up where you left off."}
        </p>
      </div>
      <div className="rv-welcome__actions">
        <ErrorText text={error} />
        <button type="button" className="rv-fbtn rv-fbtn--red" onClick={reactivate} disabled={busy}>
          <span className="rv-fbtn__in">{busy ? "One moment…" : deleted ? "Restore my account" : "Reactivate my account"}</span>
        </button>
        <a className="rv-fbtn rv-fbtn--white" href="/api/auth/export">
          <span className="rv-fbtn__in">Download my data</span>
        </a>
        <button type="button" className="rv-welcome__tour" onClick={signOut}>Not now, log out</button>
      </div>
    </section>
  );
}
