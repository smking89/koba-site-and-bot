// Who is signed in, shared by every screen.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, loadSession, saveSession } from "./api";
import { resumeSignIn } from "./social";
import type { Lifecycle, Me } from "./types";

type State =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "inactive"; lifecycle: Exclude<Lifecycle, { status: "active" }> }
  | { status: "signedIn"; me: Me };

type Auth = {
  state: State;
  refresh: () => Promise<void>;
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  setMe: (me: Me) => void;
};

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });

  const refresh = useCallback(async () => {
    const session = await api<{ session: { lifecycle?: Lifecycle } | null }>("/api/auth/session");
    if (!session.ok || !session.session) return setState({ status: "signedOut" });
    const lifecycle = session.session.lifecycle ?? { status: "active" };
    if (lifecycle.status !== "active") return setState({ status: "inactive", lifecycle });
    const me = await api<Me>("/api/rivals/me");
    if (!me.ok) return setState({ status: "signedOut" });
    setState({ status: "signedIn", me });
  }, []);

  useEffect(() => {
    (async () => {
      const token = await loadSession();
      // A Discord/Xbox sign-in that finished while Android had closed the app.
      if (!token) {
        const resumed = await resumeSignIn();
        if (resumed) await saveSession(resumed);
      }
      await refresh();
    })();
  }, [refresh]);

  const signIn = useCallback(async (token: string) => {
    await saveSession(token);
    await refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", {});
    await saveSession(null);
    setState({ status: "signedOut" });
  }, []);

  const setMe = useCallback((me: Me) => setState({ status: "signedIn", me }), []);

  return <AuthContext.Provider value={{ state, refresh, signIn, signOut, setMe }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return auth;
}

/** The signed-in player. Only use on screens that are behind sign-in. */
export function useMe() {
  const { state, setMe } = useAuth();
  if (state.status !== "signedIn") throw new Error("Not signed in");
  return { me: state.me, setMe };
}
