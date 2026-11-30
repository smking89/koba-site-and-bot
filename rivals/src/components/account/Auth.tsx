"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@/lib/api";
import { SocialIcon } from "../brand-icons";
import { ErrorText, Field, Screen } from "./Screen";

type Providers = { discord: boolean; xbox: boolean };

/** What a signed-out phone sees first. */
export function Welcome({ onLogIn, onRegister, onTour }: { onLogIn: () => void; onRegister: () => void; onTour: () => void }) {
  return (
    <section className="rv-welcome">
      <header className="rv-welcome__top">
        <Link href="/" aria-label="KOBA Rivals home">
          <img className="rv-logo-mark" src="/assets/koba-mark.png" alt="KOBA" width={34} height={34} />
        </Link>
        <button type="button" className="rv-welcome__login" onClick={onLogIn}>
          Log in
        </button>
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
        <ul className="rv-welcome__list">
          <li>Swipe through players near your skill</li>
          <li>Match, then chat and run it together</li>
          <li>Servers with live players, queue and wipe timers</li>
        </ul>
      </div>
      <div className="rv-welcome__actions">
        <button type="button" className="rv-fbtn rv-fbtn--red" onClick={onRegister}>
          <span className="rv-fbtn__in">Create account</span>
        </button>
        <button type="button" className="rv-fbtn rv-fbtn--white" onClick={onLogIn}>
          <span className="rv-fbtn__in">Log in</span>
        </button>
        <button type="button" className="rv-welcome__tour" onClick={onTour}>
          See how it works
        </button>
        <p className="rv-welcome__fine">
          Own a server? <a href="/business">List it on KOBA Rivals</a>
        </p>
      </div>
    </section>
  );
}

function OAuthButtons({ providers, verb }: { providers: Providers; verb: string }) {
  if (!providers.discord && !providers.xbox) return null;
  return (
    <>
      <div className="grid gap-2.5">
        {providers.discord ? (
          <a className="rv-fbtn rv-fbtn--white" href="/api/auth/oauth/discord/start?role=player&from=rivals">
            <span className="rv-fbtn__in">
              <SocialIcon name="discord" className="size-5 text-[#5865F2]" />
              {verb} with Discord
            </span>
          </a>
        ) : null}
        {providers.xbox ? (
          <a className="rv-fbtn rv-fbtn--white" href="/api/auth/oauth/xbox/start?role=player&from=rivals">
            <span className="rv-fbtn__in">
              <svg viewBox="0 0 24 24" className="size-5 text-[#22c55e]" fill="currentColor" aria-hidden>
                <path d="M4.1 21C6.2 22.9 9 24 12 24s5.8-1.1 7.9-3c1.9-1.9-4.3-8.7-7.9-11.4C8.4 12.3 2.2 19.1 4.1 21Zm11.2-14.4c2.5 3 7.5 10.3 6 12.9C23 17.5 24 14.9 24 12c0-3.3-1.4-6.4-3.6-8.5l-.4-.1c-.6 0-2 .4-4.7 3.2ZM3.7 3.4C1.4 5.6 0 8.7 0 12c0 2.9 1 5.5 2.7 7.5-1.4-2.6 3.6-10 6-12.9C6 3.9 4.6 3.4 4 3.4l-.3.1ZM12 3.6S9.1 1.8 6.8 1.7c-.9 0-1.5.3-1.5.3C7.4.6 9.7 0 12 0s4.6.6 6.8 2.1c0 0-.6-.4-1.5-.3-2.3.1-5.3 1.8-5.3 1.8Z" />
              </svg>
              {verb} with Xbox
            </span>
          </a>
        ) : null}
      </div>
      <p className="rv-or">or use email</p>
    </>
  );
}

function PasswordInput({ value, onChange, autoComplete, id }: { value: string; onChange: (v: string) => void; autoComplete: string; id?: string }) {
  const [show, setShow] = useState(false);
  return (
    <span className="rv-input">
      <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required minLength={autoComplete === "new-password" ? 8 : undefined} />
      <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} className="text-[#8e8e93]">
        {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
      </button>
    </span>
  );
}

export function LogIn({ providers, onBack, onDone, onRegister, initialError = "" }: { providers: Providers; onBack: () => void; onDone: () => void; onRegister: () => void; initialError?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const res = await api("/api/auth/login", { email, password, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone();
  };
  return (
    <Screen title="Log in" onBack={onBack}>
      <form className="rv-form" onSubmit={submit}>
        <OAuthButtons providers={providers} verb="Log in" />
        <Field label="Email">
          <span className="rv-input">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </span>
        </Field>
        <Field label="Password">
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        <ErrorText text={error} />
        <button type="submit" className="rv-fbtn rv-fbtn--red" disabled={busy}>
          <span className="rv-fbtn__in">{busy ? "Logging in…" : "Log in"}</span>
        </button>
        <p className="rv-switchline">
          New to KOBA Rivals? <button type="button" onClick={onRegister}>Create an account</button>
        </p>
        <p className="rv-fineprint">Forgot your password? Email <a href="mailto:support@koba.games">support@koba.games</a> from your account email.</p>
      </form>
    </Screen>
  );
}

export function Register({ providers, onBack, onDone, onLogIn }: { providers: Providers; onBack: () => void; onDone: () => void; onLogIn: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!agree) return setError("Agree to the Terms and Code of Conduct to continue.");
    setBusy(true);
    setError("");
    const res = await api("/api/auth/register", { email, password, accountType: "player", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone();
  };
  return (
    <Screen title="Create account" onBack={onBack}>
      <form className="rv-form" onSubmit={submit}>
        <OAuthButtons providers={providers} verb="Sign up" />
        <Field label="Email">
          <span className="rv-input">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </span>
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
        </Field>
        <label className="rv-check">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>
            I agree to the <a href="/terms">Terms</a>, <a href="/privacy">Privacy Policy</a> and <a href="/coc">Code of Conduct</a>.
          </span>
        </label>
        <ErrorText text={error} />
        <button type="submit" className="rv-fbtn rv-fbtn--red" disabled={busy}>
          <span className="rv-fbtn__in">{busy ? "Creating account…" : "Create account"}</span>
        </button>
        <p className="rv-switchline">
          Already have an account? <button type="button" onClick={onLogIn}>Log in</button>
        </p>
      </form>
    </Screen>
  );
}
