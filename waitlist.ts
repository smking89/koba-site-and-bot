// "Get notified at launch": email addresses from the koba.games landing page, kept until the KOBA Rivals app is out.
// Only the address, when it was added and which page it came from. Adding the same address twice changes nothing and
// says the same thing, so the form never reveals whether an address is already on the list.

export type WaitlistEntry = { email: string; at: number; source: "phone" | "desktop" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function cleanWaitlistEmail(input: unknown): { ok: true; email: string } | { ok: false; error: string } {
  const email = String(input ?? "").trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL.test(email)) return { ok: false, error: "Enter a valid email address." };
  return { ok: true, email };
}

export function addToWaitlist(list: WaitlistEntry[], email: string, source: unknown, now = Date.now()) {
  if (list.some((entry) => entry.email === email)) return false;
  list.push({ email, at: now, source: source === "phone" ? "phone" : "desktop" });
  return true;
}

/** At most `max` sign-ups per address per hour, so the form can't be used to flood the list. */
export function allowWaitlistRequest(hits: Map<string, number[]>, address: string, now = Date.now(), max = 8) {
  const recent = (hits.get(address) ?? []).filter((at) => now - at < 3_600_000);
  if (recent.length >= max) return false;
  recent.push(now);
  hits.set(address, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value as string);
  return true;
}
