"use client";

import Link from "next/link";
import { Check } from "lucide-react";

const POINTS = ["Swipe through players near your skill", "Match, then chat and run it together", "Servers with live players, queue and wipe timers"];

/**
 * What phones see at koba.games: KOBA Rivals is an app, so players get it from the App Store or Google Play and
 * sign in there. The site has no player sign-in. Business accounts sign in on a computer.
 */
export function MobileLanding({ onTour }: { onTour: () => void }) {
  return (
    <section className="rv-welcome">
      <header className="rv-welcome__top">
        <Link href="/" aria-label="KOBA Rivals home">
          <img className="rv-logo-mark" src="/assets/koba-mark.png" alt="KOBA" width={34} height={34} />
        </Link>
      </header>
      <div className="rv-welcome__hero">
        <h1 className="rv-welcome__big">
          MATCH.
          <br />
          CHAT.
          <br />
          <span className="text-rv-red">PLAY.</span>
        </h1>
        <p className="rv-welcome__lead">Find teammates and servers for Rust PC and Rust Console Edition. Let&apos;s Run It!</p>
        <ul className="rv-land__list">
          {POINTS.map((point) => (
            <li key={point}>
              <Check className="size-4" aria-hidden />
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div className="rv-welcome__actions">
        <p className="rv-store__label">Get the KOBA Rivals app</p>
        <div className="rv-store">
          <span className="rv-store__btn" aria-disabled="true">
            <span><small>Coming soon to the</small>App Store</span>
          </span>
          <span className="rv-store__btn" aria-disabled="true">
            <span><small>Coming soon on</small>Google Play</span>
          </span>
        </div>
        <button type="button" className="rv-fbtn rv-fbtn--white" onClick={onTour}>
          <span className="rv-fbtn__in">See how it works</span>
        </button>
        <p className="rv-welcome__fine">
          Own a server? <a href="/business">List it on KOBA Rivals</a>. Business accounts sign in on a computer.
        </p>
      </div>
    </section>
  );
}
