// The player card and the server card, matching the KOBA Rivals website.
import { CardBackground, Frame, Ring } from "./Looks";
import { CountUp } from "./fx";
import { useState } from "react";
import { LayoutAnimation, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Camera, Map as MapIcon, Play, Timer, X } from "lucide-react-native";
import type { Player, Server, SocialKey, Socials } from "@/lib/types";
import { color, font, gloss } from "@/theme";
import { BrandIcon, SocialIcon } from "./brand";
import { Avatar, Panel } from "./ui";
import { assetUrl } from "@/lib/api";
import { LinearGradient } from "expo-linear-gradient";

const n = (value: number) => value.toLocaleString("en-US");
/** The slow grow and shrink of an opened map. */
export const MAP_EASE = LayoutAnimation.create(700, "easeInEaseOut", "scaleY");
const SLOTS: SocialKey[] = ["discord", "kick", "twitch", "youtube", "website"];

export function flagOf(country: string) {
  const code = country.toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function countdown(at: number, now: number) {
  const left = Math.max(0, at - now);
  const d = Math.floor(left / 86_400_000), h = Math.floor((left % 86_400_000) / 3_600_000), m = Math.floor((left % 3_600_000) / 60_000);
  return d ? `${d}d ${h}h ${m}m` : `${h}h ${m}m`;
}

function Stat({ label, value, red }: { label: string; value: string | number; red?: boolean }) {
  return (
    <View style={{ width: "50%", paddingVertical: 8 }}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={[s.statValue, red && { color: color.gold }]}>{value}</Text>
    </View>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={s.miniValue}>{value}</Text>
      <Text style={s.miniLabel}>{label}</Text>
    </View>
  );
}

export function SocialRow({ socials }: { socials: Socials }) {
  return (
    <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
      {SLOTS.map((key) => {
        const href = socials[key];
        return (
          <Pressable key={key} disabled={!href} onPress={() => href && Linking.openURL(href)} accessibilityLabel={key} hitSlop={6}>
            <SocialIcon name={key} size={18} tint={href ? "#fff" : "#3f3f46"} />
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The streak counter's own icon (a fire chest). It is not a badge: badge pictures (STREAK_ART) are only for the
 * streak badges themselves, so no picture ever stands for two different things.
 */
export const STREAK_ICON = require("../../assets/kit/chest-streak.png");
/** The streak badge earned at this many days (3, 7, 14, 30). Only for the badges themselves. */
export const STREAK_ART = (days: number) =>
  days >= 30 ? require("../../assets/kit/streak-30.png") : days >= 14 ? require("../../assets/kit/streak-14.png") : days >= 7 ? require("../../assets/kit/streak-7.png") : require("../../assets/kit/streak-3.png");

/** `onPhoto` (your own card) makes the photo tappable, with a camera badge, to change your picture. */
export function PlayerCard({ player, onProfile, onPhoto, highlight }: { player: Player; onProfile?: () => void; onPhoto?: () => void; highlight?: boolean }) {
  const kd = player.deaths ? player.kills / player.deaths : player.kills;
  const look = player.look;
  return (
    // Card looks won on the rewards wheel: a frame around the card, its background, an avatar ring, the name colour.
    <Frame colors={look?.frame}>
    <Panel highlight={highlight && !look?.frame}>
      <CardBackground colors={look?.background} />
      <View style={s.head}>
        <View style={{ position: "absolute", left: 14, top: 14 }}><BrandIcon name={player.platform} size={18} /></View>
        {onProfile ? (
          <Pressable style={{ position: "absolute", right: 14, top: 14 }} onPress={onProfile} hitSlop={8} accessibilityLabel={`Open ${player.name}'s profile`}>
            <Play size={18} color="#fff" fill="#fff" />
          </Pressable>
        ) : null}
        <Pressable disabled={!onPhoto} onPress={onPhoto} accessibilityRole={onPhoto ? "button" : undefined} accessibilityLabel={onPhoto ? "Change your picture" : undefined} hitSlop={6}>
          <Ring colors={look?.ring} size={76}><Avatar src={player.avatar} size={76} /></Ring>
          {onPhoto ? (
            <View style={s.camera}><Camera size={14} color="#3b1d00" strokeWidth={2.5} /></View>
          ) : player.online ? <View style={s.online} /> : null}
        </Pressable>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}>
          <Text style={[s.name, { marginTop: 0 }, look?.name ? { color: look.name } : null]}>{player.name}</Text>
          {player.streak ? (
            <View style={s.streak} accessibilityLabel={`${player.streak}-day streak`}>
              <Image source={STREAK_ICON} style={{ width: 22, height: 22 }} contentFit="contain" />
              <Text style={s.streakText}>{player.streak}</Text>
            </View>
          ) : null}
        </View>
        <Text style={s.meta}>LVL <Text style={s.metaB}>{player.level}</Text>   EXP <Text style={s.metaB}>{n(player.exp)}</Text>   {player.region} {flagOf(player.country)}</Text>
        <Text style={s.tags}>{[...player.tags, player.groupSize].join(" · ")}</Text>
      </View>
      <View style={s.divider} />
      {/* Two numbers that matter most, big; the rest small. */}
      <View style={s.hero}>
        <View style={s.heroCell}>
          <Text style={s.heroLabel}>KOBA Score</Text>
          <CountUp to={player.score ?? 0} format={n} duration={800} style={[s.heroValue, { color: color.gold }]} />
        </View>
        <View style={s.heroRule} />
        <View style={s.heroCell}>
          <Text style={s.heroLabel}>K/D</Text>
          <Text style={[s.heroValue, { color: "#fff" }]}>{kd.toFixed(2)}</Text>
        </View>
      </View>
      {player.kills || player.deaths || player.wipes || player.raids || player.hours ? (
        <View style={s.strip}>
          <Mini label="Kills" value={n(player.kills)} />
          <Mini label="Deaths" value={n(player.deaths)} />
          <Mini label="Wipes" value={n(player.wipes)} />
          <Mini label="Hours" value={n(player.hours)} />
        </View>
      ) : (
        <Text style={s.noStats}>Stats show up as {player.id === "me" ? "you play" : "they play"}.</Text>
      )}
    </Panel>
    </Frame>
  );
}

/** "View map" grows the strip into the whole map; it closes again when the list scrolls (closeSignal changes). */
export function ServerCard({ server, now, onJoin, scrollTick = 0 }: { server: Server; now: number; onJoin?: (server: Server) => void; scrollTick?: number }) {
  // The map stays open until the list scrolls: the list bumps scrollTick, and the map only counts as open for the tick it was opened on.
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const open = openedAt === scrollTick;
  const [width, setWidth] = useState(0);
  const toggle = () => {
    LayoutAnimation.configureNext(MAP_EASE);
    setOpenedAt(open ? null : scrollTick);
  };
  const since = (() => {
    const hours = Math.floor((now - server.lastWipeAt) / 3_600_000);
    return hours < 1 ? "just now" : hours < 48 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
  })();
  const progress = Math.min(1, Math.max(0, (now - server.lastWipeAt) / Math.max(1, server.wipeAt - server.lastWipeAt)));
  return (
    <Panel>
      <View style={[s.map, open && width ? { height: width } : null]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {server.mapImage ? <Image source={assetUrl(server.mapImage)} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: "#1d2b2a" }]} />}
        {!open ? <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.35)" }]} /> : null}
        {!open ? (
          <View style={s.chips}>
            <View style={s.chip}>
              {server.platforms.map((p) => <BrandIcon key={p} name={p} size={14} />)}
              <Text style={s.chipText}>{server.family === "pc" ? "PC" : "Console"}</Text>
            </View>
            <Text style={s.chipText}>{server.players === undefined ? `Up to ${server.maxPlayers}` : `${server.players}/${server.maxPlayers} • ${server.queue ?? 0} Queue`}</Text>
          </View>
        ) : null}
        <View style={s.mapBottom}>
          <View style={{ flex: 1, opacity: open ? 0 : 1 }}>
            <Text style={s.serverName} numberOfLines={1}>{server.name}</Text>
            <Text style={s.serverSub} numberOfLines={1}>{server.region} · {server.mapSize} map</Text>
          </View>
          {server.mapImage ? (
            <Pressable onPress={toggle} hitSlop={8} style={s.mapBtn} accessibilityRole="button" accessibilityLabel={open ? "Hide the map" : `View the ${server.name} map`}>
              <Text style={s.mapBtnText}>{open ? "Hide map" : "View map"}</Text>
              {open ? <X size={14} color="#fff" /> : <MapIcon size={14} color="#fff" />}
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={{ padding: 16, gap: 14 }}>
        <View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <Timer size={15} color={color.muted} />
              <Text style={s.small}>Wiped {since}</Text>
            </View>
            <Text style={s.small}>Next <Text style={{ color: "#fff", fontFamily: font.bold, fontSize: 15 }}>{countdown(server.wipeAt, now)}</Text></Text>
          </View>
          <View style={s.track}><View style={[s.fill, { width: `${progress * 100}%` }]} /></View>
        </View>
        <View style={s.statsTight}>
          <Stat label="Gather Rate" value={server.gather} red />
          <Stat label="Wipes" value={server.wipeSchedule} />
          <Stat label="Map Size" value={n(server.mapSize)} />
          <Stat label="FPS" value={server.fps ?? "–"} />
        </View>
        {server.hashtags.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {server.hashtags.map((tag) => <Text key={tag} style={s.hashtag}>#{tag}</Text>)}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <SocialRow socials={server.socials} />
          {onJoin ? (
            <Pressable style={s.join} onPress={() => onJoin(server)} accessibilityRole="button">
              <LinearGradient colors={gloss.green} style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} />
              <View style={{ position: "relative", zIndex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Play size={14} color="#fff" fill="#fff" />
                <Text style={{ color: "#fff", fontFamily: font.bold, fontSize: 14 }}>Join Server</Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Panel>
  );
}

const s = StyleSheet.create({
  head: { alignItems: "center", paddingTop: 22, paddingBottom: 14, paddingHorizontal: 16 },
  camera: { position: "absolute", right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, backgroundColor: color.gold, borderWidth: 2.5, borderColor: "#13235f", alignItems: "center", justifyContent: "center" },
  online: { position: "absolute", right: 2, bottom: 2, width: 16, height: 16, borderRadius: 8, backgroundColor: color.green, borderWidth: 2.5, borderColor: "#162a86" },
  name: { marginTop: 10, fontFamily: font.heading, fontSize: 22, color: "#fff", textShadowColor: "rgba(10,16,60,0.7)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  meta: { marginTop: 4, fontFamily: font.body, fontSize: 13, color: color.muted },
  metaB: { fontFamily: font.bold, color: "#fff" },
  tags: { marginTop: 6, fontFamily: font.body, fontSize: 13, color: color.soft, textAlign: "center" },
  hero: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  heroCell: { flex: 1, alignItems: "center" },
  heroRule: { width: 1, height: 40, backgroundColor: "rgba(255,255,255,0.12)" },
  heroLabel: { fontFamily: font.bold, fontSize: 11.5, letterSpacing: 1, color: color.muted, textTransform: "uppercase" },
  heroValue: { marginTop: 2, fontFamily: font.heading, fontSize: 32, textShadowColor: "rgba(0,0,0,0.35)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 3 },
  strip: { flexDirection: "row", marginHorizontal: 16, marginBottom: 16, marginTop: 8, paddingVertical: 10, borderRadius: 14, backgroundColor: "rgba(4,8,30,0.35)" },
  miniValue: { fontFamily: font.bold, fontSize: 16, color: "#fff" },
  miniLabel: { fontFamily: font.body, fontSize: 11.5, color: color.muted, marginTop: 1 },
  noStats: { textAlign: "center", fontFamily: font.body, fontSize: 13, color: color.muted, marginTop: 6, marginBottom: 16 },
  divider: { height: 2, backgroundColor: "rgba(255,204,51,0.35)", marginHorizontal: 16, borderRadius: 1 },
  stats: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 20, paddingVertical: 8 },
  statsTight: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 4 },
  statLabel: { fontFamily: font.body, fontSize: 12.5, color: color.muted },
  statValue: { marginTop: 2, fontFamily: font.bold, fontSize: 20, color: "#fff" },
  map: { height: 128, overflow: "hidden" },
  chips: { position: "absolute", left: 12, right: 12, top: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6 },
  chipText: { color: "#fff", fontFamily: font.bold, fontSize: 12.5, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 3 },
  mapBottom: { position: "absolute", left: 12, right: 12, bottom: 8, flexDirection: "row", alignItems: "flex-end", gap: 10 },
  serverName: { color: "#fff", fontFamily: font.bold, fontSize: 16, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 3 },
  serverSub: { color: "rgba(255,255,255,0.7)", fontFamily: font.body, fontSize: 12 },
  mapBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingBottom: 2 },
  mapBtnText: { color: "#fff", fontFamily: font.bold, fontSize: 12.5, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 3 },
  small: { fontFamily: font.body, fontSize: 13, color: color.muted },
  track: { marginTop: 8, height: 3, borderRadius: 2, backgroundColor: color.border },
  fill: { height: 3, borderRadius: 2, backgroundColor: "#fff" },
  hashtag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: "rgba(12,20,80,0.55)", color: "#fff", fontFamily: font.medium, fontSize: 13, overflow: "hidden" },
  join: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 2, borderColor: "#0c1450", overflow: "hidden" },
  streak: { flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: "rgba(12,20,80,0.6)" },
  streakText: { fontFamily: font.heading, fontSize: 14, color: color.gold },
});
