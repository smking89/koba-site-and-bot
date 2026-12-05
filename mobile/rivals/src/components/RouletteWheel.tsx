// The free-spin wheel and its prize icons, drawn from code (no art pack).
// Wedges, plate, rim, pointer and hub are plain SVG shapes; each pocket's icon and label sit on top.
import { Animated, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import type { PrizeIcon as PrizeIconName, RewardsState } from "@/lib/rewards";
import { font } from "@/theme";

/** A point on a circle, 0° at the top and clockwise. */
const at = (cx: number, cy: number, rad: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)] as const;
};

/** One pie slice from the centre to the rim, between two angles. */
function wedge(cx: number, cy: number, rad: number, from: number, to: number) {
  const [x0, y0] = at(cx, cy, rad, from);
  const [x1, y1] = at(cx, cy, rad, to);
  return `M${cx} ${cy} L${x0} ${y0} A${rad} ${rad} 0 0 1 ${x1} ${y1} Z`;
}

/** Five-pointed star path. */
function starPath(cx: number, cy: number, outer: number, inner: number) {
  let d = "";
  for (let i = 0; i < 10; i += 1) {
    const rad = i % 2 ? inner : outer;
    const [x, y] = at(cx, cy, rad, (i * 360) / 10);
    d += `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)} `;
  }
  return `${d}Z`;
}

/** The prize icons: coin, boost, look, star, shield and gem, all drawn. */
export function PrizeIcon({ name, size = 24 }: { name: PrizeIconName; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "coin" ? (
        <>
          <Circle cx="12" cy="12" r="10" fill="#e0a400" />
          <Circle cx="12" cy="12" r="8.2" fill="#ffc21f" />
          <Path d="M12 6.6v10.8M9.4 9.2h4.1a1.9 1.9 0 0 1 0 3.8H9.4M9.4 13h4.4" stroke="#8a5a00" strokeWidth="1.7" strokeLinecap="round" fill="none" />
        </>
      ) : null}
      {name === "gem" ? (
        <>
          <Path d="M6 4h12l3.4 5L12 21 2.6 9Z" fill="#38bdf8" />
          <Path d="M6 4 2.6 9H12M18 4l3.4 5H12M12 4v17" stroke="#0b6a94" strokeWidth="1.1" fill="none" />
          <Path d="M6 4h6L9 9Z" fill="#bfeaff" opacity="0.65" />
        </>
      ) : null}
      {name === "boost" ? (
        <>
          <Circle cx="12" cy="12" r="10" fill="rgba(52,196,106,0.18)" />
          <Path d="M13.4 2.5 6 13.2h4.9L10.2 21.5 18 10.6h-5Z" fill="#c8ff5e" stroke="#34c46a" strokeWidth="1" strokeLinejoin="round" />
        </>
      ) : null}
      {name === "look" ? (
        <>
          <Rect x="2.5" y="4.5" width="19" height="15" rx="3.2" fill="#a855f7" opacity="0.25" />
          <Rect x="2.5" y="4.5" width="19" height="15" rx="3.2" stroke="#a855f7" strokeWidth="1.6" fill="none" />
          <Circle cx="8.6" cy="10" r="1.7" fill="#ffc21f" />
          <Path d="M4.6 17.4 9.8 12l3.2 3.3 2.6-2.4 3.6 4.5Z" fill="#d8b4fe" />
        </>
      ) : null}
      {name === "star" ? <Path d={starPath(12, 12, 10.5, 4.6)} fill="#ffc21f" /> : null}
      {name === "shield" ? (
        <>
          <Path d="M12 2.2 20.4 5v6.1c0 5.2-3.4 9.2-8.4 10.7-5-1.5-8.4-5.5-8.4-10.7V5Z" fill="#3d7de0" />
          <Path d="M12 4.4 18.4 6.6v4.5c0 4-2.6 7.1-6.4 8.3-3.8-1.2-6.4-4.3-6.4-8.3V6.6Z" fill="#7db2ff" opacity="0.55" />
          <Path d="m8.4 11.9 2.5 2.5 4.7-4.9" stroke="#08122b" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      ) : null}
    </Svg>
  );
}

/**
 * The wheel: a dark plate, gold rim and eight wedges that turn under a fixed pointer.
 * `turn` animates in degrees; the labels stay upright in their pocket as the wheel spins.
 */
export function Wheel({ size, pockets, turn }: { size: number; pockets: RewardsState["wheel"]; turn: Animated.AnimatedInterpolation<string> | string }) {
  const r = size / 2;
  const step = 360 / Math.max(1, pockets.length);
  return (
    <View style={{ width: size, height: size }}>
      {/* Glow behind the plate. */}
      <Svg width={size * 1.4} height={size * 1.4} viewBox="0 0 100 100" style={{ position: "absolute", left: -size * 0.2, top: -size * 0.2 }}>
        <Defs>
          <RadialGradient id="glow" cx="50" cy="50" r="50">
            <Stop offset="0" stopColor="#7b5cff" stopOpacity="0.55" />
            <Stop offset="0.55" stopColor="#4b2bd0" stopOpacity="0.25" />
            <Stop offset="1" stopColor="#0b0620" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="50" cy="50" r="50" fill="url(#glow)" />
      </Svg>

      {/* The plate and its rim. */}
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={StyleSheet.absoluteFill}>
        <Circle cx={r} cy={r} r={r} fill="#0d0a24" />
        <Circle cx={r} cy={r} r={r - 2} fill="none" stroke="#ffc21f" strokeWidth={Math.max(3, size * 0.014)} />
        <Circle cx={r} cy={r} r={r - 9} fill="none" stroke="rgba(0,0,0,0.55)" strokeWidth={Math.max(2, size * 0.012)} />
      </Svg>

      <Animated.View style={{ position: "absolute", width: size, height: size, transform: [{ rotate: turn }] }}>
        {/* The wedges. */}
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="wedgeA" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#33267a" />
              <Stop offset="1" stopColor="#241a5e" />
            </LinearGradient>
            <LinearGradient id="wedgeB" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#1d1747" />
              <Stop offset="1" stopColor="#151034" />
            </LinearGradient>
          </Defs>
          {pockets.map((_, i) => (
            <Path
              key={i}
              d={wedge(r, r, r - 6, i * step - step / 2, i * step + step / 2)}
              fill={i % 2 ? "url(#wedgeB)" : "url(#wedgeA)"}
              stroke="#ffc21f"
              strokeOpacity={0.3}
              strokeWidth={1}
            />
          ))}
          <Circle cx={r} cy={r} r={r * 0.26} fill="#0d0a24" stroke="#ffc21f" strokeOpacity={0.45} strokeWidth={2} />
        </Svg>

        {/* Prize icon and label in each pocket, upright at the rim. */}
        {pockets.map((p, i) => (
          <View key={i} style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${i * step}deg` }] }]} pointerEvents="none">
            <View style={{ position: "absolute", left: r - size * 0.11, top: size * 0.07, width: size * 0.22, alignItems: "center" }}>
              {/* Counter-rotate the label so it reads upright at rest, while still turning with the wheel. */}
              <View style={{ alignItems: "center", transform: [{ rotate: `${-i * step}deg` }] }}>
                <PrizeIcon name={p.icon} size={size * 0.12} />
                <Text numberOfLines={2} style={[st.pocketText, { fontSize: Math.max(9, size * 0.032) }]}>
                  {p.label.replace("Profile ", "").replace("Streak ", "")}
                </Text>
              </View>
            </View>
          </View>
        ))}
      </Animated.View>

      {/* Inner shadow over the pocket ring. */}
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Circle cx={r} cy={r} r={r * 0.97} fill="none" stroke="rgba(0,0,0,0.5)" strokeWidth={Math.max(4, size * 0.02)} />
      </Svg>

      {/* The pointer at the top: a gold arrow over the winning pocket. */}
      <Svg width={size * 0.22} height={size * 0.16} viewBox="0 0 44 32" style={{ position: "absolute", left: r - size * 0.11, top: -size * 0.055 }} pointerEvents="none">
        <Path d="M22 30 3 4h38Z" fill="#ffc21f" stroke="#8a5a00" strokeWidth="2" strokeLinejoin="round" />
        <Path d="M22 22 12 8h20Z" fill="#fff4cc" opacity="0.75" />
      </Svg>

      {/* The hub. */}
      <Svg width={size * 0.22} height={size * 0.22} viewBox="0 0 44 44" style={{ position: "absolute", left: r - size * 0.11, top: r - size * 0.11 }} pointerEvents="none">
        <Circle cx="22" cy="22" r="21" fill="#e0a400" />
        <Circle cx="22" cy="22" r="17" fill="#ffc21f" />
        <Circle cx="22" cy="22" r="7" fill="#1b1405" />
      </Svg>
    </View>
  );
}

const st = StyleSheet.create({
  pocketText: { fontFamily: font.heading, color: "#fff", textAlign: "center", lineHeight: 13, textShadowColor: "rgba(0,0,30,0.8)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1 },
});

