"use client";

import { useRef, useState, type FormEvent } from "react";
import { Camera } from "lucide-react";
import { api, COUNTRIES, PLATFORM_NAME, REGION_LABEL, squareImage, type Group, type Me, type Platform, type Region, type RivalsProfile } from "@/lib/api";
import { Avatar } from "../Avatar";
import { SocialIcon } from "../brand-icons";
import { flagOf } from "../card/Card";
import { Picker } from "../Picker";
import { ErrorText, Field, Screen } from "./Screen";

const PLATFORMS: Platform[] = ["playstation", "xbox", "steam"];
const REGIONS: Region[] = ["na", "eu", "oce", "asia-sa"];
const GROUPS: Group[] = ["Solo", "Duo", "Trio", "Quad", "Zerg"];
// Same order and logos as the five slots on a card.
const SOCIALS = [
  ["discord", "Discord", "discord.gg/yourserver"],
  ["kick", "Kick", "kick.com/you"],
  ["twitch", "Twitch", "twitch.tv/you"],
  ["youtube", "YouTube", "youtube.com/@you"],
  ["website", "Website", "yoursite.com"],
] as const;

/** Card setup after sign-up, and Edit profile later: the same form. */
export function ProfileForm({ me, onSaved, onBack, first = false }: { me: Me; onSaved: (me: Me) => void; onBack?: () => void; first?: boolean }) {
  const start: RivalsProfile = me.profile ?? {
    gamertag: me.account.name.replace(/[^A-Za-z0-9 _.-]/g, "").slice(0, 24),
    platform: "playstation", region: "na", country: "", groupSize: "Duo", bio: "", tags: [], socials: {}, discoverable: true, showOnline: true,
  };
  const [form, setForm] = useState(start);
  const [avatar, setAvatar] = useState(me.account.avatar);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof RivalsProfile>(key: K, value: RivalsProfile[K]) => setForm((f) => ({ ...f, [key]: value }));
  const toggleTag = (tag: string) =>
    setForm((f) => (f.tags.includes(tag) ? { ...f, tags: f.tags.filter((t) => t !== tag) } : f.tags.length >= 3 ? f : { ...f, tags: [...f.tags, tag] }));

  const pickPhoto = async (picked?: File) => {
    if (!picked) return;
    setError("");
    try {
      const dataUrl = await squareImage(picked);
      setBusy(true);
      const res = await api<{ profile: { avatar?: string } }>("/api/profile", { avatar: dataUrl });
      setBusy(false);
      if (!res.ok) return setError(res.error);
      setAvatar(res.profile.avatar ?? "");
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "Could not use that picture.");
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const res = await api<Me>("/api/rivals/me", form);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onSaved(res);
  };

  return (
    <Screen title={first ? "Set up your card" : "Edit profile"} onBack={onBack}>
      <form className="rv-form" onSubmit={submit}>
        {first ? <p className="rv-fineprint !mt-0 !text-left">This is what other players see when they swipe. You can change it any time.</p> : null}
        <div className="rv-photo">
          <Avatar name={form.gamertag || "you"} src={avatar} size={88} />
          <div className="grid gap-2">
            <button type="button" className="rv-fbtn rv-fbtn--white rv-fbtn--sm rv-fbtn--inline" onClick={() => file.current?.click()} disabled={busy}>
              <span className="rv-fbtn__in">
                <Camera className="size-4" />
                {avatar ? "Change photo" : "Add photo"}
              </span>
            </button>
            {avatar ? (
              <button type="button" className="rv-linkbtn" onClick={async () => { const r = await api("/api/profile", { avatar: "" }); if (r.ok) setAvatar(""); }}>
                Remove photo
              </button>
            ) : null}
          </div>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        </div>

        <Field label="Gamertag" hint="2 to 24 letters, numbers, spaces, dots, dashes or underscores.">
          <span className="rv-input">
            <input value={form.gamertag} onChange={(e) => set("gamertag", e.target.value)} maxLength={24} required autoComplete="nickname" />
          </span>
        </Field>
        <Field label="Platform">
          <span className="rv-seg">
            {PLATFORMS.map((p) => (
              <button key={p} type="button" className={form.platform === p ? "is-active" : ""} onClick={() => set("platform", p)} aria-pressed={form.platform === p}>
                {PLATFORM_NAME[p]}
              </button>
            ))}
          </span>
        </Field>
        <Field label="Region">
          <span className="rv-seg">
            {REGIONS.map((r) => (
              <button key={r} type="button" className={form.region === r ? "is-active" : ""} onClick={() => set("region", r)} aria-pressed={form.region === r}>
                {REGION_LABEL[r]}
              </button>
            ))}
          </span>
        </Field>
        <Field label="Group size">
          <span className="rv-seg">
            {GROUPS.map((g) => (
              <button key={g} type="button" className={form.groupSize === g ? "is-active" : ""} onClick={() => set("groupSize", g)} aria-pressed={form.groupSize === g}>
                {g}
              </button>
            ))}
          </span>
        </Field>
        <Field label={`Playstyle (${form.tags.length}/3)`}>
          <span className="flex flex-wrap gap-1.5">
            {me.options.tags.map((tag) => (
              <button key={tag} type="button" className={`rv-tag${form.tags.includes(tag) ? " is-active" : ""}`} onClick={() => toggleTag(tag)} aria-pressed={form.tags.includes(tag)}>
                {tag}
              </button>
            ))}
          </span>
        </Field>
        <Field label="Bio" hint={`${form.bio.length}/200`}>
          <span className="rv-input rv-input--area">
            <textarea value={form.bio} onChange={(e) => set("bio", e.target.value.slice(0, 200))} rows={3} placeholder="How you play, when you're on, what you're looking for." />
          </span>
        </Field>
        {/* Not a <label>: a label would re-click the picker when an option in its sheet is chosen. */}
        <div className="rv-field">
          <span className="rv-field__label">Country</span>
          <Picker label="Country" value={form.country} onChange={(v) => set("country", v)} searchable options={COUNTRIES.map(([code, name]) => ({ value: code, label: name, icon: code ? flagOf(code) : undefined }))} />
          <span className="rv-field__hint">Shows as a flag on your card.</span>
        </div>
        {!first ? (
          <Field label="Links">
            <span className="grid gap-2">
              {SOCIALS.map(([key, label, placeholder]) => (
                <span key={key} className="rv-input">
                  <SocialIcon name={key} className={`size-5 shrink-0 ${form.socials[key] ? "text-white" : "text-[#5b5b63]"}`} />
                  <input value={form.socials[key] ?? ""} onChange={(e) => set("socials", { ...form.socials, [key]: e.target.value })} placeholder={placeholder} aria-label={`${label} link`} autoComplete="off" spellCheck={false} />
                </span>
              ))}
            </span>
          </Field>
        ) : null}
        <ErrorText text={error} />
        <button type="submit" className="rv-fbtn rv-fbtn--red" disabled={busy}>
          <span className="rv-fbtn__in">{busy ? "Saving…" : first ? "Start matching" : "Save profile"}</span>
        </button>
      </form>
    </Screen>
  );
}
