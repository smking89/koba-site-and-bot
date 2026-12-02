/**
 * Test tools for tester accounts, so every feature can be tried on the live app without waiting days.
 *
 * - Testers are the usernames in KOBA_TESTERS (comma-separated, set in the server's env file). Nobody else can call
 *   these tools; for everyone else the routes answer "not found".
 * - Tools: add KOBA Points, spins, boosts or shields; unlock every card look; reset rewards; set the streak to any day
 *   (the next check-in counts as the day after); let today's check-in be claimed again.
 * - KOBA Tester: a built-in teammate (no email, no password, can't sign in, never in decks or on leaderboards).
 *   A tester can match with it in one tap; it answers every message, and says so when a GIF comes through (KLIPY).
 */

import { LOOKS, rewardsOf } from "./rewards.ts";
import { localDay, MILESTONES, type Streak } from "./streaks.ts";
import { rivalsTables } from "./rivals.ts";

export const BUDDY_ID = "koba-tester";
type Store = any;
type AccountLike = { id: string; username?: string; [key: string]: any };

export function isTester(account: AccountLike | null | undefined) {
  const list = String(process.env.KOBA_TESTERS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(account?.username && list.includes(String(account.username).toLowerCase()));
}

/** The KOBA Tester account, made the first time it's needed. */
export function ensureBuddy(store: Store, now: number) {
  const db = rivalsTables(store);
  let buddy = db.accounts.find((a: any) => a.id === BUDDY_ID);
  if (!buddy) {
    buddy = {
      id: BUDDY_ID,
      name: "KOBA Tester",
      username: "kobatester",
      kobaId: "KOBA-TESTER",
      role: "player",
      createdAt: now,
      testBuddy: true,
      rivals: {
        gamertag: "KOBATester", platform: "xbox", region: "na", country: "US", groupSize: "Duo",
        bio: "Test teammate. I answer every message.", tags: ["Tester"], socials: {},
        discoverable: false, showOnline: true, leaderboard: false, allowFollows: false, groupInvites: "nobody",
      },
    };
    db.accounts.push(buddy as any);
  }
  // Older copies were named koba_tester; the card shows the gamertag when it matches the username.
  if ((buddy as any).username !== "kobatester") { (buddy as any).username = "kobatester"; (buddy as any).rivals.gamertag = "KOBATester"; }
  (buddy as any).rivalsSeenAt = now;
  return buddy;
}

const n = (v: unknown, fallback: number, max: number) => Math.max(1, Math.min(max, Math.round(Number(v) || fallback)));

/** Runs one test tool. Callers check isTester first. */
export function testAction(store: Store, account: AccountLike, action: string, body: Record<string, any>, now: number, newId: () => string) {
  const r = rewardsOf(account);
  switch (action) {
    case "points": { const k = n(body.amount, 1000, 100_000); r.points += k; r.lifetime += k; return { ok: true as const, note: `Added ${k} KOBA Points.` }; }
    case "spins": { const k = n(body.amount, 5, 100); r.spins += k; return { ok: true as const, note: `Added ${k} spins.` }; }
    case "boosts": { const k = n(body.amount, 3, 100); r.boosts += k; return { ok: true as const, note: `Added ${k} boosts.` }; }
    case "shields": { const k = n(body.amount, 3, 100); r.shields += k; return { ok: true as const, note: `Added ${k} streak shields.` }; }
    case "unlock-looks": r.owned = LOOKS.map((l) => l.id); return { ok: true as const, note: "Every card look unlocked." };
    case "reset-rewards": delete account.rewards; rewardsOf(account); return { ok: true as const, note: "Rewards reset to nothing." };
    case "streak": {
      // Pretend the last check-in was yesterday on day `days`: the next check-in counts as day days + 1.
      const days = Math.max(0, Math.min(365, Math.round(Number(body.days) || 0)));
      if (!days) { delete account.streak; return { ok: true as const, note: "Streak cleared. Your next check-in is day 1." }; }
      const tz = (account.streak as Streak | undefined)?.tz ?? (typeof body.tz === "string" ? body.tz : "UTC");
      const milestones: Streak["milestones"] = {};
      for (const m of MILESTONES) if (days >= m) milestones[m] = now;
      account.streak = { current: days, longest: Math.max(days, Number(account.streak?.longest) || 0), lastDay: localDay(now - 86_400_000, tz), tz, lastAt: now - 86_400_000, milestones } satisfies Streak;
      return { ok: true as const, note: `Streak set to ${days}. Check in now for day ${days + 1}.` };
    }
    case "recheckin": {
      const s = account.streak as Streak | undefined;
      if (!s) return { ok: true as const, note: "No streak yet: just check in." };
      s.current = Math.max(0, s.current - (s.lastDay === localDay(now, s.tz ?? "UTC") ? 1 : 0));
      s.lastDay = localDay(now - 86_400_000, s.tz ?? "UTC");
      s.lastAt = now - 86_400_000;
      return { ok: true as const, note: "Today's check-in can be claimed again." };
    }
    case "buddy": {
      const buddy = ensureBuddy(store, now);
      const db = rivalsTables(store);
      let match = db.rivalsMatches.find((m: any) => !m.closedAt && ((m.a === account.id && m.b === buddy.id) || (m.b === account.id && m.a === buddy.id)));
      if (!match) {
        match = { id: newId(), a: buddy.id, b: account.id, at: now, readAt: {} };
        db.rivalsMatches.push(match);
        db.rivalsMessages.push({ id: newId(), matchId: match.id, from: buddy.id, text: "Hey, I'm the KOBA Tester. Send me a message or a GIF and I'll answer.", at: now });
      }
      return { ok: true as const, note: "You're matched with KOBA Tester. Open Chat.", matchId: match.id };
    }
    default:
      return { ok: false as const, error: "Unknown test tool." };
  }
}

/** KOBA Tester answers right away, so chat and GIFs can be tested alone. */
export function buddyReply(store: Store, matchId: string, sent: { text: string; gif?: unknown }, now: number, newId: () => string) {
  const db = rivalsTables(store);
  const match = db.rivalsMatches.find((m: any) => m.id === matchId && !m.closedAt);
  if (!match || (match.a !== BUDDY_ID && match.b !== BUDDY_ID)) return;
  const text = sent.gif
    ? "Got your GIF. KLIPY works."
    : `Got it: "${String(sent.text).slice(0, 120)}"`;
  db.rivalsMessages.push({ id: newId(), matchId, from: BUDDY_ID, text, at: now + 1 });
}
