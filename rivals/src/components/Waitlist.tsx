"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";

/** "Get notified at launch": one email field. KOBA only uses the address to say the app is out. */
export function Waitlist({ source }: { source: "phone" | "desktop" }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setState("sending");
    const res = await api("/api/waitlist", { email, source });
    if (!res.ok) {
      setState("idle");
      return setError(res.error);
    }
    setState("done");
  };
  if (state === "done") {
    return (
      <p className="rv-waitlist__done" role="status">
        You&apos;re on the list. We&apos;ll email you when KOBA Rivals is out.
      </p>
    );
  }
  return (
    <form className="rv-waitlist" onSubmit={submit} noValidate>
      <label className="sr-only" htmlFor={`waitlist-${source}`}>Email address</label>
      <input
        id={`waitlist-${source}`}
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="Your email"
        value={email}
        onChange={(event) => { setEmail(event.target.value); setError(""); }}
        required
      />
      <button type="submit" className="rv-fbtn rv-fbtn--gold rv-fbtn--sm" disabled={state === "sending" || !email.trim()}>
        <span className="rv-fbtn__in">{state === "sending" ? "Adding…" : "Notify me"}</span>
      </button>
      {error ? <p className="rv-waitlist__error" role="alert">{error}</p> : null}
    </form>
  );
}
