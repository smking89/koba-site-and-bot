"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { Server } from "@/lib/types";
import { Sheet } from "./Sheet";

/** How to join: the connect command on PC, the in-game search on console. */
export function JoinSheet({ server, onClose }: { server: Server; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(server.connect);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Sheet title={server.name} kicker="JOIN SERVER" onClose={onClose}>
      <p className="mt-4 text-[13.5px] text-white/65">
        {server.family === "pc" ? "Open the F1 console in Rust and paste this:" : "On your console, open Rust, then:"}
      </p>
      <div className="mt-2 flex items-center gap-2 border border-white/12 bg-black/60 p-3">
        <code className="min-w-0 flex-1 break-words font-mono text-[13px] text-white">{server.connect}</code>
        {server.family === "pc" ? (
          <button type="button" className="rv-icon-btn" onClick={copy} aria-label={copied ? "Copied" : "Copy connect command"}>
            {copied ? <Check className="size-4 text-rv-green" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          </button>
        ) : null}
      </div>
      <button type="button" className="rv-fbtn rv-fbtn--red mt-5" onClick={onClose}>
        <span className="rv-fbtn__in">Done</span>
      </button>
    </Sheet>
  );
}
