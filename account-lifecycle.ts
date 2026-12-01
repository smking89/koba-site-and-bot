/**
 * Account lifecycle for every KOBA account (player and Business): deactivate, delete with a 30-day hold, reactivate,
 * and a copy of the account's data.
 *
 * Deactivated and deleted accounts are hidden everywhere (matchmaking, chats, server listings, public pages) and
 * can't use the site until they reactivate. A deleted account is kept for 30 days; signing in during that time offers
 * to restore it. After 30 days it is removed for good (purgeDueAccounts).
 */

export const DELETE_HOLD_MS = 30 * 86_400_000;

export type AccountStatus = "deactivated" | "deleted";

type AccountLike = {
  id: string;
  name: string;
  email?: string;
  role: string;
  kobaId?: string;
  createdAt: number;
  passwordHash?: string;
  status?: AccountStatus;
  closedAt?: number;
  [key: string]: unknown;
};

export const isActive = (account?: { status?: AccountStatus } | null) => Boolean(account) && !account!.status;

/** When a deleted account is removed for good, or null. */
export const purgeAt = (account: { status?: AccountStatus; closedAt?: number }) =>
  account.status === "deleted" && account.closedAt ? account.closedAt + DELETE_HOLD_MS : null;

/** What the browser is told about an inactive account, so it can offer to reactivate. */
export function lifecycleView(account: { status?: AccountStatus; closedAt?: number }) {
  if (!account.status) return { status: "active" as const };
  return { status: account.status, closedAt: account.closedAt ?? null, purgeAt: purgeAt(account) };
}

export function closeAccount(account: AccountLike, status: AccountStatus, now: number) {
  account.status = status;
  account.closedAt = now;
}

export function reopenAccount(account: AccountLike) {
  delete account.status;
  delete account.closedAt;
}

/** Paid plans must be cancelled before a Business account is deleted, so nobody keeps paying for a deleted account. */
export function blocksDeletion(account: { plan?: string; planStatus?: string; planLifetime?: string | null }) {
  const paying = (account.plan === "pro" || account.plan === "max") && (account.planStatus === "active" || account.planStatus === "trialing" || account.planStatus === "past_due");
  return paying && !account.planLifetime ? "Cancel your plan in Plan & billing first, then delete the account." : null;
}

const SECRET_KEYS = new Set(["passwordHash", "stripeCustomerId", "stripeSubscriptionId", "lifetimePaymentIntent", "chargebackDisputes", "xblRefresh"]);

/**
 * A copy of everything KOBA holds about this account, as plain JSON. Secrets (password hash, payment provider ids) are
 * left out; other players' private data is left out too: their messages to you are included, their cards are not.
 */
export function accountExport(store: any, account: AccountLike, now: number) {
  const id = account.id;
  const own: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(account)) if (!SECRET_KEYS.has(key)) own[key] = value;
  const matches = (store.rivalsMatches ?? []).filter((m: any) => m.a === id || m.b === id);
  const matchIds = new Set(matches.map((m: any) => m.id));
  const nameOf = (other: string) => {
    const a = store.accounts.find((x: any) => x.id === other);
    if (!a?.rivals) return "Deleted player";
    const typed = a.rivals.gamertag ?? "";
    return a.username ? (typed.toLowerCase() === a.username ? typed : a.username) : typed;
  };
  return {
    exportedAt: new Date(now).toISOString(),
    about: "Your KOBA account data. Times are milliseconds since 1 January 1970 (UTC).",
    account: own,
    profileImages: store.profileImages?.[`account:${id}`] ?? null,
    rivals: {
      swipes: (store.rivalsSwipes ?? []).filter((s: any) => s.from === id).map((s: any) => ({ player: nameOf(s.to), like: s.like, at: s.at })),
      matches: matches.map((m: any) => ({
        with: nameOf(m.a === id ? m.b : m.a),
        at: m.at,
        closedAt: m.closedAt ?? null,
        messages: (store.rivalsMessages ?? []).filter((x: any) => x.matchId === m.id).map((x: any) => ({ from: x.from === id ? "you" : nameOf(x.from), text: x.text, at: x.at })),
      })),
      reportsYouMade: (store.rivalsReports ?? []).filter((r: any) => r.from === id).map((r: any) => ({ about: nameOf(r.about), reason: r.reason, detail: r.detail, at: r.at })),
      playersYouBlocked: (store.rivalsBlocks ?? []).filter((b: any) => b.from === id).map((b: any) => ({ player: nameOf(b.to), at: b.at })),
      messagesInChats: [...matchIds].length,
    },
    publicPages: (store.publicPages ?? []).filter((p: any) => p.ownerId === id),
    badgeGrants: (store.badgeGrants ?? []).filter((g: any) => g.accountId === id),
  };
}

/** Accounts whose 30-day hold has ended. */
export function dueForPurge(accounts: AccountLike[], now: number) {
  return accounts.filter((a) => {
    const at = purgeAt(a);
    return at !== null && at <= now;
  });
}
