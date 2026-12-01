// Tab bar icons: the same drawings as the koba.games website, as shiny solid shapes (gold, or red for the open tab).
import Svg, { Circle, ClipPath, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

export type NavIconName = "friends" | "match" | "clans" | "chats" | "profile";

const ICONS: Record<NavIconName, { body: string; lines?: string; dots?: [number, number, number][]; soft?: boolean }> = {
  friends: {
    body: "M9 4a3.6 3.6 0 1 1 0 7.2A3.6 3.6 0 0 1 9 4Zm0 9c3.9 0 6.8 2.3 6.8 5.6v1.4H2.2v-1.4C2.2 15.3 5.1 13 9 13Zm7.6-8.3a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm.6 8.4c2.8.3 4.6 2.2 4.6 5v1.4h-4.2v-1.4c0-1.9-.6-3.6-1.7-4.9.4 0 .9-.1 1.3-.1Z",
  },
  match: {
    // A game controller: wide rounded top, two grips with a gap between them, a plus d-pad and four face buttons.
    body: "M8.5 4.5H15.5C18.6 4.5 21.3 6.7 21.8 9.8L22.6 15.8C22.9 18.1 21.3 19.6 19.5 19.6C18.4 19.6 17.5 19 17 18L15 14H9L7 18C6.5 19 5.6 19.6 4.5 19.6C2.7 19.6 1.1 18.1 1.4 15.8L2.2 9.8C2.7 6.7 5.4 4.5 8.5 4.5Z",
    lines: "M7.4 7.6v4.2M5.3 9.7h4.2",
    dots: [[16.5, 7.7, 1], [18.5, 9.7, 1], [16.5, 11.7, 1], [14.5, 9.7, 1]],
  },
  clans: {
    // A shield with a chevron and a star: clans, teams and rankings.
    body: "M12 2.4 20 5.4v6.3c0 5.1-3.4 8.8-8 10.4-4.6-1.6-8-5.3-8-10.4V5.4l8-3Z",
    lines: "M8.3 13.2 12 15.6l3.7-2.4",
    dots: [[12, 9.4, 1.6]],
  },
  chats: {
    body: "M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.64l-19 6.5a.5.5 0 0 0-.02.94l7.93 3.18a2 2 0 0 1 1.11 1.11Z",
    lines: "m21.85 2.15-10.94 10.94",
    // The fold runs across the whole plane, so it's drawn in the icon's own deep shade, not the dark cut colour
    // (a long dark line made this one icon look brown next to the others).
    soft: true,
  },
  profile: {
    body: "M12 3.5a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4Zm0 10.2c4.6 0 8 2.6 8 6v.8H4v-.8c0-3.4 3.4-6 8-6Z",
  },
};

/** Gold fill for tabs you're not on, KOBA red for the one you're on: light at the top, deeper at the bottom. */
const FILL = {
  idle: { stops: ["#ffe68f", "#ffc531", "#e98b00"], cut: "#5a2a00" },
  active: { stops: ["#ff8a7e", "#f80801", "#a30400"], cut: "#4a0000" },
};

/** The tab bar's own colours, so the outline around each icon looks like part of the bar. */
export const BAR = { fill: "#0a0f26", line: "#25336b" };
/** Extra room around the icon for its outline, in drawing units (the icon itself is 24 units). */
const PAD = 4.5;
const VIEW = 24 + PAD * 2;
/** Space between the icon and the line that traces it, in drawing units. */
const GAP = 2.8;

/**
 * A tab icon drawn as a shiny solid shape: the icon's own outline filled with a gradient, a dark edge, a soft shine
 * across the top, and its details (d-pad, buttons, the plane's fold) cut in.
 *
 * `edge` is where the top of the tab bar crosses the icon (pixels from the icon's top). Above it, the icon gets a
 * band in the bar's colour with the bar's line around it, so the bar's top line rises up and traces each icon's shape.
 */
export function NavIcon({ name, active, size = 52, edge }: { name: NavIconName; active: boolean; size?: number; edge?: number }) {
  const icon = ICONS[name];
  const look = active ? FILL.active : FILL.idle;
  const id = `${name}-${active ? "on" : "off"}`;
  const unit = VIEW / size;
  // The line part of the outline stops where the bar begins, so no ring shows inside the bar.
  const cut = edge === undefined ? 0 : Math.min(1, Math.max(0, (edge * unit) / VIEW));
  return (
    <Svg width={size} height={size} viewBox={`${-PAD} ${-PAD} ${VIEW} ${VIEW}`}>
      <Defs>
        <LinearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={look.stops[0]} />
          <Stop offset="0.5" stopColor={look.stops[1]} />
          <Stop offset="1" stopColor={look.stops[2]} />
        </LinearGradient>
        <LinearGradient id={`ring-${id}`} gradientUnits="userSpaceOnUse" x1="0" y1={-PAD} x2="0" y2={24 + PAD}>
          <Stop offset="0" stopColor={BAR.line} stopOpacity={1} />
          <Stop offset={cut} stopColor={BAR.line} stopOpacity={1} />
          <Stop offset={cut} stopColor={BAR.line} stopOpacity={0} />
          <Stop offset="1" stopColor={BAR.line} stopOpacity={0} />
        </LinearGradient>
        <ClipPath id={`clip-${id}`}>
          <Path d={icon.body} />
        </ClipPath>
      </Defs>
      {edge !== undefined ? (
        <>
          <Path d={icon.body} fill={`url(#ring-${id})`} stroke={`url(#ring-${id})`} strokeWidth={GAP * 2 + 2.2 * unit} strokeLinejoin="round" />
          <Path d={icon.body} fill={BAR.fill} stroke={BAR.fill} strokeWidth={GAP * 2} strokeLinejoin="round" />
        </>
      ) : null}
      <Path d={icon.body} fill={`url(#fill-${id})`} stroke="#160a24" strokeWidth={1.6} strokeLinejoin="round" />
      <Rect x="-1" y="-1" width="26" height="10" fill="rgba(255,255,255,0.28)" clipPath={`url(#clip-${id})`} />
      {icon.lines ? <Path d={icon.lines} fill="none" stroke={icon.soft ? look.stops[2] : look.cut} strokeWidth={icon.soft ? 1.3 : 2} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {icon.dots?.map(([cx, cy, r]) => <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={look.cut} />)}
    </Svg>
  );
}
