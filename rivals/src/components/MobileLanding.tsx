"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { Big } from "./Big";
import { Waitlist } from "./Waitlist";
import { Previews } from "./Previews";
import { SiteFooter } from "./SiteFooter";

const POINTS = ["Swipe through players near your skill", "Match, then chat and run it together", "Join a squad, or start your own"];

/**
 * What phones see at koba.games: KOBA Rivals is an app, so players get it from the App Store or Google Play and
 * sign in there. The site has no player sign-in. Business accounts sign in on a computer.
 */
export function MobileLanding({ onTour }: { onTour: () => void }) {
  return (
    <>
    <section className="rv-welcome">
      <header className="rv-welcome__top">
        <Link href="/" aria-label="KOBA Rivals home">
          <img className="rv-logo-mark" src="/assets/app/rivals-r.png" alt="KOBA Rivals" width={40} height={40} />
        </Link>
      </header>
      <div className="rv-welcome__hero">
        <h1 className="rv-welcome__big rv-tilt" aria-label="Match. Chat. Play.">
          <Big tone="white">MATCH.</Big>
          <Big tone="white">CHAT.</Big>
          <Big>PLAY.</Big>
        </h1>
        <p className="rv-welcome__lead">Find teammates and squads for Rust PC and Rust Console Edition. Let&apos;s Run It!</p>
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
        <Waitlist source="phone" />
        <div className="rv-store">
          <span className="rv-store__btn" aria-disabled="true">
            <span><small>Coming soon to the</small>App Store</span>
          </span>
          <span className="rv-store__btn" aria-disabled="true">
            <span><small>Coming soon on</small>Google Play</span>
          </span>
        </div>
        <button type="button" className="rv-fbtn rv-fbtn--red" onClick={onTour}>
          <span className="rv-fbtn__in">See how it works</span>
        </button>
        <a className="rv-welcome__tour rv-welcome__tour--center" href="#app-previews">See the app</a>
      </div>
    </section>
    <Previews id="app-previews" />
    <SiteFooter />
    </>
  );
}
