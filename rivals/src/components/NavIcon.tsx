// Tab bar icons: a 2px grey outline (round caps and joins) when inactive, a solid glyph when active.
// Each icon is a body (outlined or filled) plus details (drawn in the background colour when solid).

export type NavIconName = "news" | "friends" | "match" | "chats" | "profile";

const ICONS: Record<NavIconName, { body: string; lines?: string; dots?: [number, number, number][] }> = {
  news: {
    body: "M6 3.5h12A2.5 2.5 0 0 1 20.5 6v12a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6A2.5 2.5 0 0 1 6 3.5Z",
    lines: "M7.5 8.5h9M7.5 12h9M7.5 15.5h5.5",
  },
  friends: {
    body: "M9 4a3.6 3.6 0 1 1 0 7.2A3.6 3.6 0 0 1 9 4Zm0 9c3.9 0 6.8 2.3 6.8 5.6v1.4H2.2v-1.4C2.2 15.3 5.1 13 9 13Zm7.6-8.3a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm.6 8.4c2.8.3 4.6 2.2 4.6 5v1.4h-4.2v-1.4c0-1.9-.6-3.6-1.7-4.9.4 0 .9-.1 1.3-.1Z",
  },
  match: {
    body: "M7.2 5.5h9.6a5 5 0 0 1 4.9 4.1l1 5.5a3 3 0 0 1-5.1 2.6L15.4 16H8.6l-2.2 1.7a3 3 0 0 1-5.1-2.6l1-5.5a5 5 0 0 1 4.9-4.1Z",
    lines: "M8.5 8.8v4.2M6.4 10.9h4.2",
    dots: [[15.6, 9.6, 1.1], [17.8, 12, 1.1]],
  },
  chats: {
    body: "M12 3.2a8.8 8.8 0 1 1-4.1 16.6L3.4 21l1.2-4.4A8.8 8.8 0 0 1 12 3.2Z",
    dots: [[8, 12, 1.15], [12, 12, 1.15], [16, 12, 1.15]],
  },
  profile: {
    body: "M12 3.5a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4Zm0 10.2c4.6 0 8 2.6 8 6v.8H4v-.8c0-3.4 3.4-6 8-6Z",
  },
};

export function NavIcon({ name, active, className = "" }: { name: NavIconName; active: boolean; className?: string }) {
  const icon = ICONS[name];
  const cut = "var(--rv-tabbar-bg)";
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d={icon.body} fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth={active ? 0 : 2} strokeLinecap="round" strokeLinejoin="round" />
      {icon.lines ? <path d={icon.lines} fill="none" stroke={active ? cut : "currentColor"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {icon.dots?.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={active ? cut : "currentColor"} />)}
    </svg>
  );
}
