"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Me } from "@/lib/api";
import { RivalsApp } from "./RivalsApp";
import { LogIn, Register, Welcome } from "./account/Auth";
import { ProfileForm } from "./account/ProfileForm";
import { Reactivate, type Lifecycle } from "./account/Reactivate";

type View = "loading" | "welcome" | "login" | "register" | "setup" | "app" | "tour" | "reactivate";
type Session = { session: { accountId?: string; lifecycle?: Lifecycle } | null; providers: { discord: boolean; xbox: boolean } };

/**
 * Phones: signed-out visitors get the welcome page, then log in or create an account and set up their card.
 * The desktop landing page shows the app in a phone with `?preview=1`, which skips sign-in and uses sample data.
 */
export function Root() {
  const [view, setView] = useState<View>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [providers, setProviders] = useState({ discord: false, xbox: false });
  const [preview, setPreview] = useState(false);
  const [authError, setAuthError] = useState("");
  const [lifecycle, setLifecycle] = useState<Lifecycle>({ status: "active" });

  const load = useCallback(async () => {
    const auth = await api<Session>("/api/auth/session");
    if (auth.ok) setProviders(auth.providers);
    if (!auth.ok || !auth.session) {
      setMe(null);
      const params = new URLSearchParams(window.location.search);
      setAuthError(params.get("auth_error") ?? "");
      if (params.get("auth_error")) history.replaceState(null, "", window.location.pathname + window.location.hash);
      return setView(params.get("register") === "1" ? "register" : params.get("login") === "1" || params.get("auth_error") || window.location.hash === "#settings" ? "login" : "welcome");
    }
    const state = auth.session.lifecycle ?? { status: "active" };
    setLifecycle(state);
    if (state.status !== "active") return setView("reactivate");
    const mine = await api<Me>("/api/rivals/me");
    if (!mine.ok) return setView("welcome");
    setMe(mine);
    setView(mine.profile ? "app" : "setup");
  }, []);

  useEffect(() => {
    const isPreview = new URLSearchParams(window.location.search).get("preview") === "1";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first render matches the static HTML; this picks the real screen
    setPreview(isPreview);
    if (isPreview) setView("app");
    else load();
  }, [load]);

  if (preview) return <RivalsApp me={null} />;
  if (view === "tour") return <RivalsApp me={null} previewBanner={{ onCreate: () => setView("register"), onExit: () => setView("welcome") }} />;
  if (view === "loading") return <div className="rv-splash"><img className="rv-logo-mark" src="/assets/koba-mark.png" alt="KOBA" width={120} height={120} /></div>;
  if (view === "welcome") return <Welcome onLogIn={() => setView("login")} onRegister={() => setView("register")} onTour={() => setView("tour")} />;
  if (view === "login") return <LogIn providers={providers} initialError={authError} onBack={() => setView("welcome")} onDone={load} onRegister={() => setView("register")} />;
  if (view === "register") return <Register providers={providers} onBack={() => setView("welcome")} onDone={load} onLogIn={() => setView("login")} />;
  if (view === "reactivate" && lifecycle.status !== "active") return <Reactivate lifecycle={lifecycle} onDone={load} onSignedOut={() => setView("welcome")} />;
  if (view === "setup" && me) return <ProfileForm me={me} first onSaved={(next) => { setMe(next); setView("app"); }} />;
  return <RivalsApp me={me} onMe={setMe} onSignedOut={() => { setMe(null); setView("welcome"); }} />;
}
