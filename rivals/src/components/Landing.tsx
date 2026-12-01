"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Big } from "./Big";

/** What big screens see: the pitch, with the live app running inside a phone. */
export function Landing() {
  const [showPhone, setShowPhone] = useState(false);
  // The app inside takes a few seconds to start; until it says it's ready the phone shows the logo, not a blank or
  // half-loaded screen.
  const [phoneReady, setPhoneReady] = useState(false);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin === window.location.origin && event.data === "koba-preview-ready") setPhoneReady(true);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  const screen = useRef<HTMLDivElement>(null);
  // The app inside is a 390 × 844 phone screen, scaled to whatever height the frame has.
  useEffect(() => {
    const node = screen.current;
    if (!node) return;
    const fit = () => node.style.setProperty("--rv-phone-scale", String(node.clientHeight / 844));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    // Only the top window on a big screen embeds the app, so the app inside never embeds itself again.
    const wide = window.matchMedia("(min-width: 1024px)");
    const update = () => setShowPhone(window.self === window.top && wide.matches);
    update();
    wide.addEventListener("change", update);
    return () => wide.removeEventListener("change", update);
  }, []);
  return (
    <div className="rv-land">
      <header className="rv-land__nav">
        <Link href="/" className="rv-land__brand" aria-label="KOBA Rivals home">
          <img className="rv-logo-word" src="/assets/koba-wordmark.png" alt="KOBA" width={96} height={48} />
        </Link>
        <nav className="rv-land__links" aria-label="Main">
          <a href="/business">For server owners</a>
          <a href="/business/app/" className="rv-fbtn rv-fbtn--white rv-fbtn--sm rv-fbtn--inline">
            <span className="rv-fbtn__in">Business sign in</span>
          </a>
        </nav>
      </header>

      <main className="rv-land__grid">
        <section>
          <h1 className="rv-land__big rv-tilt" aria-label="Match. Chat. Play.">
            <Big tone="white">MATCH.</Big>
            <Big tone="white">CHAT.</Big>
            <Big>PLAY.</Big>
          </h1>
          <p className="rv-land__lead">KOBA Rivals finds you teammates and servers for Rust PC and Rust Console Edition. Let&apos;s Run It!</p>
        </section>

        <div className="rv-phone" aria-label="KOBA Rivals running on a phone">
          <div className="rv-phone__screen" ref={screen}>
            {showPhone ? <iframe src="/?preview=1" title="KOBA Rivals app preview" style={{ opacity: phoneReady ? 1 : 0, transition: "opacity 0.4s ease" }} /> : null}
            {!phoneReady ? <div className="rv-phone__fallback"><img src="/assets/app/rivals-r.png" alt="KOBA Rivals" width={180} height={180} /></div> : null}
          </div>
        </div>

        <section>
          <h2 className="rv-land__side" aria-label="Find teammates to play with">
            <Big tone="white">FIND TEAMMATES</Big>
            <Big>TO PLAY WITH</Big>
          </h2>
          <ul className="rv-land__list">
            {[
              "Swipe through players near your skill",
              "Match, then chat and run it together",
              "Servers with live players, queue and wipe timers",
              "PlayStation, Xbox and Steam",
            ].map((line) => (
              <li key={line}>
                <Check className="size-4" strokeWidth={3} aria-hidden />
                {line}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="rv-land__foot">
        <span>© 2026 KOBA · Not affiliated with Facepunch Studios or Double Eleven.</span>
        <nav aria-label="Legal">
          <a href="/business">Server owners</a>
          <a href="/terms">Terms</a>
          <a href="/privacy">Privacy</a>
          <a href="/coc">Code of Conduct</a>
        </nav>
      </footer>
    </div>
  );
}
