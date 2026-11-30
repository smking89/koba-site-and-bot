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
  const [view, setView] = useState<"main" | "password" | "delete">("main");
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
  if (view === "delete") return <DeleteForm hasPassword={me.account.hasPassword} onBack={() => setView("main")} onDone={onSignedOut} />;

  return (
    <Screen title="Settings" onBack={onBack}>
      <div className="rv-form">
        {msg ? <p className="rv-note">{msg}</p> : null}
        <p className="rv-label !mt-0">Account</p>
        <div className="rv-group">
          <Row label="Edit profile" onClick={onEdit} />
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
          {me.account.role === "player" ? <Row label="Delete account" onClick={() => setView("delete")} danger /> : null}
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

function DeleteForm({ hasPassword, onBack, onDone }: { hasPassword: boolean; onBack: () => void; onDone: () => void }) {
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const res = await api("/api/auth/delete", { confirm, password });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone();
  };
  return (
    <Screen title="Delete account" onBack={onBack}>
      <form className="rv-form" onSubmit={submit}>
        <p className="rv-note rv-note--danger">This permanently deletes your KOBA account, your card and your photo. It can&apos;t be undone.</p>
        {hasPassword ? (
          <Field label="Password">
            <span className="rv-input"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></span>
          </Field>
        ) : null}
        <Field label="Type DELETE to confirm">
          <span className="rv-input"><input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoCapitalize="characters" required /></span>
        </Field>
        <ErrorText text={error} />
        <button type="submit" className="rv-fbtn rv-fbtn--red" disabled={busy || confirm !== "DELETE"}>
          <span className="rv-fbtn__in">{busy ? "Deleting…" : "Delete my account"}</span>
        </button>
      </form>
    </Screen>
  );
}
