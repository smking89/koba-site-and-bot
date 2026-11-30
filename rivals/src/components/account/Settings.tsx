"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronRight } from "lucide-react";
import { PlatformIcon, SocialIcon } from "../brand-icons";
import { api, type Me } from "@/lib/api";
import { ErrorText, Field, Screen } from "./Screen";

function Row({ label, value, href, onClick, danger }: { label: string; value?: ReactNode; href?: string; onClick?: () => void; danger?: boolean }) {
  const inner = (
    <>
      <span className={danger ? "text-rv-red" : ""}>{label}</span>
      <span className="flex items-center gap-1 text-[#8e8e93]">
        {value}
        {href || onClick ? <ChevronRight className="size-5" /> : null}
      </span>
    </>
  );
  if (href) return <a className="rv-row-item" href={href}>{inner}</a>;
  if (onClick) return <button type="button" className="rv-row-item" onClick={onClick}>{inner}</button>;
  return <div className="rv-row-item">{inner}</div>;
}

/** A connected sign-in: Discord or Xbox. Connecting opens the provider, then comes back here. */
function Connect({ provider, linked }: { provider: "discord" | "xbox"; linked: boolean }) {
  const name = provider === "discord" ? "Discord" : "Xbox";
  return (
    <div className="rv-row-item">
      <span className="flex items-center gap-3">
        {provider === "discord" ? <SocialIcon name="discord" className="size-5 text-white" /> : <PlatformIcon platform="xbox" className="size-5 text-white" />}
        {name}
      </span>
      {linked ? (
        <span className="flex items-center gap-1.5 text-[14px] text-[#2fd16b]">
          <Check className="size-4" /> Connected
        </span>
      ) : (
        <a className="rv-connect" href={`/api/auth/oauth/${provider}/start?link=1&from=rivals`}>
          Connect
        </a>
      )}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="rv-row-item">
      <span>
        <span className="block">{label}</span>
        <span className="block text-[12.5px] text-[#8e8e93]">{hint}</span>
      </span>
      <span className="rv-toggle">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span aria-hidden />
      </span>
    </label>
  );
}

export function Settings({ me, onBack, onChanged, onSignedOut, onEdit, notice = "" }: { me: Me; onBack: () => void; onChanged: (me: Me) => void; onSignedOut: () => void; onEdit: () => void; notice?: string }) {
  const [view, setView] = useState<"main" | "password" | "delete" | "deactivate" | "username">("main");
  const [msg, setMsg] = useState(notice);
  const saveToggle = async (key: "discoverable" | "showOnline", value: boolean) => {
    const res = await api<Me>("/api/rivals/me", { [key]: value });
    if (res.ok) onChanged(res);
    else setMsg(res.error);
  };
  const signOut = async () => {
    await api("/api/auth/logout", {});
    onSignedOut();
  };

  if (view === "password") return <PasswordForm hasPassword={me.account.hasPassword} onBack={() => setView("main")} onDone={() => { setView("main"); setMsg("Password saved. Other devices were signed out."); }} />;
  if (view === "username") return <UsernameForm current={me.account.username} onBack={() => setView("main")} onDone={(username) => { onChanged({ ...me, account: { ...me.account, username } }); setView("main"); setMsg(username ? `Your page is live at koba.games/@${username}` : "Username removed. Your public page is off."); }} />;
  if (view === "delete" || view === "deactivate") return <CloseForm kind={view} hasPassword={me.account.hasPassword} onBack={() => setView("main")} onDone={onSignedOut} />;

  return (
    <Screen title="Settings" onBack={onBack}>
      <div className="rv-form">
        {msg ? <p className="rv-note">{msg}</p> : null}
        <p className="rv-label !mt-0">Account</p>
        <div className="rv-group">
          <Row label="Edit profile" onClick={onEdit} />
          <Row label="Username" value={me.account.username ? `@${me.account.username}` : "Not set"} onClick={() => setView("username")} />
          {me.account.username ? <Row label="Your public page" value={`koba.games/@${me.account.username}`} href={`/@${me.account.username}`} /> : null}
          <Row label="Email" value={me.account.email || "Not set"} />
          <Row label="KOBA ID" value={me.account.kobaId} />
          <Row label={me.account.hasPassword ? "Change password" : "Set a password"} onClick={() => setView("password")} />
          <Connect provider="discord" linked={me.account.linked.discord} />
          <Connect provider="xbox" linked={me.account.linked.xbox} />
        </div>
        {me.profile ? (
          <>
            <p className="rv-label">Privacy</p>
            <div className="rv-group">
              <Toggle label="Show me in matchmaking" hint="Other players can find your card." checked={me.profile.discoverable} onChange={(v) => saveToggle("discoverable", v)} />
              <Toggle label="Show when I'm online" hint="The green dot on your card." checked={me.profile.showOnline} onChange={(v) => saveToggle("showOnline", v)} />
            </div>
          </>
        ) : null}
        <p className="rv-label">Help &amp; legal</p>
        <div className="rv-group">
          <Row label="Terms" href="/terms" />
          <Row label="Privacy Policy" href="/privacy" />
          <Row label="Code of Conduct" href="/coc" />
          <Row label="Contact support" href="mailto:support@koba.games" />
          {me.account.role === "owner" ? <Row label="Business dashboard" href="/business/app/" /> : <Row label="Own a server?" href="/business" />}
        </div>
        <div className="rv-group mt-6">
          <Row label="Log out" onClick={signOut} />
        </div>
        <p className="rv-label">Your data</p>
        <div className="rv-group">
          <Row label="Download my data" href="/api/auth/export" />
          <Row label="Deactivate account" onClick={() => setView("deactivate")} />
          <Row label="Delete account" onClick={() => setView("delete")} danger />
        </div>
      </div>
    </Screen>
  );
}

function PasswordForm({ hasPassword, onBack, onDone }: { hasPassword: boolean; onBack: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const res = await api("/api/auth/password", { current, next });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone();
  };
  return (
    <Screen title={hasPassword ? "Change password" : "Set a password"} onBack={onBack}>
      <form className="rv-form" onSubmit={submit}>
        {hasPassword ? (
          <Field label="Current password">
            <span className="rv-input"><input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required /></span>
          </Field>
        ) : null}
        <Field label="New password" hint="At least 8 characters. Other devices are signed out.">
          <span className="rv-input"><input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required /></span>
        </Field>
        <ErrorText text={error} />
        <button type="submit" className="rv-fbtn rv-fbtn--red" disabled={busy}>
          <span className="rv-fbtn__in">{busy ? "Saving…" : "Save password"}</span>
        </button>
      </form>
    </Screen>
  );
}

const CLOSE_COPY = {
  deactivate: {
    title: "Deactivate account",
    word: "DEACTIVATE",
    button: "Deactivate my account",
    busy: "Deactivating…",
    note: "Your card, chats and server pages are hidden until you come back. Sign in any time to reactivate; nothing is deleted.",
  },
  delete: {
    title: "Delete account",
    word: "DELETE",
    button: "Delete my account",
    busy: "Deleting…",
    note: "Your account is hidden now and deleted for good after 30 days, with your card, photo, chats and server pages. Sign in before then to restore it. Download your data first if you want a copy.",
  },
} as const;

/** Deactivate (hidden until you sign in again) or delete (hidden, removed for good after 30 days). */
function CloseForm({ kind, hasPassword, onBack, onDone }: { kind: "deactivate" | "delete"; hasPassword: boolean; onBack: () => void; onDone: () => void }) {
  const copy = CLOSE_COPY[kind];
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const res = await api(`/api/auth/${kind}`, { confirm, password });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone();
  };
  return (
    <Screen title={copy.title} onBack={onBack}>
      <form className="rv-form" onSubmit={submit}>
        <p className={`rv-note${kind === "delete" ? " rv-note--danger" : ""}`}>{copy.note}</p>
        {hasPassword ? (
          <Field label="Password">
            <span className="rv-input"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></span>
          </Field>
        ) : null}
        <Field label={`Type ${copy.word} to confirm`}>
          <span className="rv-input"><input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoCapitalize="characters" required /></span>
        </Field>
        <ErrorText text={error} />
        <button type="submit" className="rv-fbtn rv-fbtn--red" disabled={busy || confirm !== copy.word}>
          <span className="rv-fbtn__in">{busy ? copy.busy : copy.button}</span>
        </button>
      </form>
    </Screen>
  );
}

/** The username is the address of the player's public page: koba.games/@username. */
function UsernameForm({ current, onBack, onDone }: { current: string; onBack: () => void; onDone: (username: string) => void }) {
  const [value, setValue] = useState(current);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = value.trim().replace(/^@/, "").toLowerCase();
  const save = async (next: string) => {
    setBusy(true);
    const res = await api<{ username: string }>("/api/auth/username", { username: next });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone(res.username);
  };
  return (
    <Screen title="Username" onBack={onBack}>
      <form className="rv-form" onSubmit={(event) => { event.preventDefault(); save(clean); }}>
        <Field label="Username" hint="3 to 20 letters, numbers or underscores. Anyone with the link can see your page: your card, score and links. Never your email.">
          <span className="rv-input">
            <span className="text-[#8e8e93]">@</span>
            <input value={value} onChange={(e) => { setValue(e.target.value); setError(""); }} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={21} placeholder="yourname" required />
          </span>
        </Field>
        <p className="text-[13px] text-white/55">Your page: <span className="text-white">koba.games/@{clean || "yourname"}</span></p>
        <ErrorText text={error} />
        <button type="submit" className="rv-fbtn rv-fbtn--red" disabled={busy || !clean || clean === current}>
          <span className="rv-fbtn__in">{busy ? "Saving…" : "Save username"}</span>
        </button>
        {current ? (
          <button type="button" className="rv-fbtn rv-fbtn--white" disabled={busy} onClick={() => save("")}>
            <span className="rv-fbtn__in">Remove username and turn off my page</span>
          </button>
        ) : null}
      </form>
    </Screen>
  );
}
