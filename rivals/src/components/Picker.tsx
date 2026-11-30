"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Sheet } from "./Sheet";

export type PickerOption = { value: string; label: string; icon?: string };

/** A drop-down that matches the app: a field that opens a bottom sheet list, with search for long lists. */
export function Picker({ label, value, options, onChange, searchable = false }: { label: string; value: string; options: PickerOption[]; onChange: (value: string) => void; searchable?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = options.find((o) => o.value === value) ?? options[0];
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);
  return (
    <>
      <button type="button" className="rv-input rv-picker" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${label}: ${current?.label ?? ""}`}>
        {current?.icon ? <span className="text-[18px] leading-none">{current.icon}</span> : null}
        <span className="flex-1 truncate text-left text-[16px] text-white">{current?.label}</span>
        <ChevronDown className="size-5 text-[#8e8e93]" aria-hidden />
      </button>
      {open ? (
        <Sheet title={label} onClose={() => { setOpen(false); setQuery(""); }}>
          {searchable ? (
            <label className="rv-input mt-4">
              <Search className="size-4 text-[#8e8e93]" aria-hidden />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label={`Search ${label}`} />
            </label>
          ) : null}
          <div className="rv-group mt-3" role="listbox" aria-label={label}>
            {shown.map((o) => (
              <button
                key={o.value || "none"}
                type="button"
                role="option"
                aria-selected={o.value === value}
                className="rv-row-item"
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                  setQuery("");
                }}
              >
                <span className="flex items-center gap-3">
                  {o.icon ? <span className="text-[18px] leading-none">{o.icon}</span> : <span className="w-[18px]" />}
                  {o.label}
                </span>
                {o.value === value ? <Check className="size-5 text-rv-red" aria-hidden /> : null}
              </button>
            ))}
            {!shown.length ? <p className="rv-row-item text-[#8e8e93]">No matches</p> : null}
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
