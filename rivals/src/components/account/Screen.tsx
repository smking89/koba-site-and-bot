"use client";

import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

/** A full-height page with a back button and a title, for account screens. */
export function Screen({ title, onBack, children, action }: { title: string; onBack?: () => void; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rv-screen" aria-label={title}>
      <header className="rv-top">
        <div>
          {onBack ? (
            <button type="button" className="rv-top__btn" onClick={onBack} aria-label="Back">
              <ChevronLeft className="size-7" />
            </button>
          ) : null}
        </div>
        <h1 className="rv-top__title">{title}</h1>
        <div className="rv-top__icons">{action}</div>
      </header>
      <div className="rv-screen__body">{children}</div>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="rv-field">
      <span className="rv-field__label">{label}</span>
      {children}
      {hint ? <span className="rv-field__hint">{hint}</span> : null}
    </label>
  );
}

export function ErrorText({ text }: { text: string }) {
  return text ? (
    <p className="rv-error" role="alert">
      {text}
    </p>
  ) : null;
}
