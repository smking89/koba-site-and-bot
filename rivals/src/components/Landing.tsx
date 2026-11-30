"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";

/** What big screens see: the pitch, with the live app running inside a phone. */
export function Landing() {
  const [showPhone, setShowPhone] = useState(false);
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
          <h1 className="rv-land__big">
            <span>MATCH.</span>
            <span>CHAT.</span>
            <span className="text-rv-red">PLAY.</span>
          </h1>
          <p className="rv-land__lead">KOBA Rivals finds you teammates and servers for Rust PC and Rust Console Edition. Let&apos;s Run It!</p>
        </section>

        <div className="rv-phone" aria-label="KOBA Rivals running on a phone">
          <div className="rv-phone__screen" ref={screen}>
            {showPhone ? <iframe src="/?preview=1" title="KOBA Rivals app preview" /> : <div className="rv-phone__fallback">KOBA RIVALS</div>}
          </div>
        </div>

        <section>
          <h2 className="rv-land__side">
            FIND TEAMMATES
            <br />
            <span className="text-rv-red">TO PLAY WITH</span>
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
          <div className="hud rv-news mt-8" style={{ maxWidth: 340 }}>
            <div className="hud__in p-4">
              <p className="rv-kicker">ON YOUR PHONE</p>
              <p className="mt-2 text-[14px] leading-relaxed text-white/75">
                KOBA Rivals is made for phones. Open <span className="font-mono text-white">koba.games</span> on your phone to start matching, or try it right here.
              </p>
            </div>
          </div>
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
