"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

/** A bottom sheet with a grab handle; closes on Escape or a tap outside. */
export function Sheet({ title, kicker, onClose, children }: { title: string; kicker?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="rv-sheet-backdrop" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section className="rv-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <span className="rv-sheet__grip" aria-hidden />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {kicker ? <p className="rv-kicker">{kicker}</p> : null}
            <h2 className="mt-1 truncate">{title}</h2>
          </div>
          <button type="button" className="rv-icon-btn shrink-0" onClick={onClose} aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
