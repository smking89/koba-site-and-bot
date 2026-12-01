"use client";

import { useEffect, useState } from "react";
import { RivalsApp } from "./RivalsApp";
import { MobileLanding } from "./MobileLanding";

/**
 * Phones get the app landing page: players sign up and sign in in the KOBA Rivals app, not on the website.
 * "See how it works" opens the app preview with sample players and servers. The desktop landing page embeds the
 * same preview in a phone with `?preview=1`.
 */
export function Root() {
  const [view, setView] = useState<"landing" | "tour" | "preview">("landing");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first render matches the static HTML; this picks the real screen
    if (new URLSearchParams(window.location.search).get("preview") === "1") setView("preview");
  }, []);

  // Tell the desktop landing page the preview is ready, so it can swap its placeholder for the app.
  useEffect(() => {
    if (view === "preview" && window.parent !== window) window.parent.postMessage("koba-preview-ready", window.location.origin);
  }, [view]);

  if (view === "preview") return <RivalsApp me={null} />;
  if (view === "tour") return <RivalsApp me={null} previewBanner={{ onCreate: () => setView("landing"), onExit: () => setView("landing") }} />;
  return <MobileLanding onTour={() => setView("tour")} />;
}
