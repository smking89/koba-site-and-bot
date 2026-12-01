// Leaderboards: players by KOBA Score, clans and teams by their members' combined KOBA Score. Global or by region.
// The top three stand on a podium (gold, silver and wood chests, a glow behind first place); the rest slide in.
import { useCallback, useEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Avatar } from "./ui";
import { CountUp, PopIn } from "./fx";
import { GroupCrest } from "./GroupBits";
import { CLAN_ART, loadBoard, REGIONS, type Board, type BoardRow } from "@/lib/clans";
import { color, font } from "@/theme";

const BOARDS = [
  { key: "players", label: "Players" },
  { key: "clans", label: "Clans" },
  { key: "teams", label: "Teams" },
] as const;

function Spin({ children, size }: { children: React.ReactNode; size: number }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 9000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={{ position: "absolute", width: size, height: size, transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>{children}</Animated.View>;
}

function Face({ row, kind, size }: { row: BoardRow; kind: string; size: number }) {
  if (kind === "players") return <Avatar src={row.avatar} size={size} />;
  return <GroupCrest kind={kind === "clans" ? "clan" : "team"} avatar={row.avatar} tag={row.tag ?? "?"} size={size} />;
}

const label = (row: BoardRow, kind: string) => (kind === "players" ? row.name : `${row.name}`);
const sub = (row: BoardRow, kind: string) => (kind === "players" ? `${row.clanTag ? `[${row.clanTag}] ` : ""}${row.region ?? ""}` : `[${row.tag}] · ${row.size}/${row.cap}`);

function Podium({ rows, kind }: { rows: BoardRow[]; kind: string }) {
  // 2nd, 1st, 3rd from left to right; first stands highest.
  const order = [rows[1], rows[0], rows[2]];
  const chest = [CLAN_ART.silver, CLAN_ART.gold, CLAN_ART.wood];
  const lift = [26, 0, 40];
  return (
    <View style={st.podium}>
      {order.map((row, i) =>
        row ? (
          <PopIn key={row.id} delay={[250, 0, 450][i]} from={0.4} style={[st.spot, { marginTop: lift[i] }]}>
            {i === 1 ? <Spin size={190}><Image source={CLAN_ART.glow} style={{ width: 190, height: 190, opacity: 0.85 }} contentFit="contain" /></Spin> : null}
            <Face row={row} kind={kind} size={i === 1 ? 76 : 60} />
            <Text numberOfLines={1} style={[st.spotName, i === 1 && { fontSize: 16 }]}>{label(row, kind)}</Text>
            <CountUp to={row.score} format={(n) => n.toLocaleString("en-US")} duration={1100} style={[st.spotScore, i === 1 && { fontSize: 19 }]} />
            <Image source={chest[i]} style={{ width: i === 1 ? 84 : 66, height: i === 1 ? 84 : 66, marginTop: 2 }} contentFit="contain" />
            <Text style={st.place}>{row.place}</Text>
          </PopIn>
        ) : (
          <View key={i} style={st.spot} />
        ),
      )}
    </View>
  );
}

function Row({ row, kind, mine, delay = 0 }: { row: BoardRow; kind: string; mine?: boolean; delay?: number }) {
  const open = () => (kind !== "players" ? router.push({ pathname: "/group/[id]", params: { id: row.id } }) : undefined);
  return (
    <PopIn delay={delay} from={0.92}>
      <Pressable onPress={open} disabled={kind === "players"} style={[st.row, mine && st.rowMine]}>
        <Text style={st.rowPlace}>{row.place}</Text>
        <Face row={row} kind={kind} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={st.rowName}>{label(row, kind)}{mine ? "  (you)" : ""}</Text>
          <Text numberOfLines={1} style={st.rowSub}>{sub(row, kind)}</Text>
        </View>
        <Text style={st.rowScore}>{row.score.toLocaleString("en-US")}</Text>
      </Pressable>
    </PopIn>
  );
}

export function Leaderboards() {
  const [board, setBoard] = useState<(typeof BOARDS)[number]["key"]>("players");
  const [region, setRegion] = useState("global");
  const [data, setData] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setData(null);
    const res = await loadBoard(board, region);
    if (res.ok) setData(res);
    else setError(res.error);
  }, [board, region]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the board the player picked
    load();
  }, [load]);
  const rest = data?.rows.slice(3) ?? [];
  const meShown = data?.me && data.me.place <= (data?.rows.length ?? 0);
  return (
    <View style={{ gap: 12 }}>
      <View style={st.chips}>
        {BOARDS.map((b) => (
          <Pressable key={b.key} onPress={() => setBoard(b.key)} style={[st.chip, board === b.key && st.chipOn]} accessibilityRole="tab" accessibilityState={{ selected: board === b.key }}>
            <Text style={[st.chipText, board === b.key && st.chipTextOn]}>{b.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={[st.chips, { flexWrap: "wrap" }]}>
        {REGIONS.map((r) => (
          <Pressable key={r.key} onPress={() => setRegion(r.key)} style={[st.region, region === r.key && st.regionOn]} accessibilityRole="tab" accessibilityState={{ selected: region === r.key }}>
            <Text style={[st.regionText, region === r.key && { color: "#3b1d00" }]}>{r.label}</Text>
          </Pressable>
        ))}
      </View>
      {!data ? (
        <Text style={st.empty}>{error || "Loading…"}</Text>
      ) : !data.rows.length ? (
        <Text style={st.empty}>{board === "players" ? "No players here yet." : `No ${board} here yet. Start one!`}</Text>
      ) : (
        <>
          <Podium key={`${board}-${region}`} rows={data.rows} kind={board} />
          <View style={{ gap: 6 }}>
            {rest.map((row, i) => <Row key={row.id} row={row} kind={board} mine={data.me?.id === row.id} delay={500 + Math.min(i, 12) * 60} />)}
          </View>
          {data.me && !meShown ? (
            <View style={{ marginTop: 6 }}>
              <Text style={st.youLabel}>{board === "players" ? "YOU" : board === "clans" ? "YOUR CLAN" : "YOUR TEAM"}</Text>
              <Row row={data.me} kind={board} mine />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: "row", gap: 8, justifyContent: "center" },
  chip: { flex: 1, height: 40, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: "#0d1433", borderWidth: 1, borderColor: color.border },
  chipOn: { backgroundColor: color.red, borderColor: color.red },
  chipText: { fontFamily: font.heading, fontSize: 14, color: color.muted, letterSpacing: 0.5 },
  chipTextOn: { color: "#fff" },
  region: { paddingHorizontal: 14, height: 32, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: "#141d40" },
  regionOn: { backgroundColor: color.gold },
  regionText: { fontFamily: font.bold, fontSize: 13, color: color.soft },
  empty: { textAlign: "center", fontFamily: font.body, fontSize: 15, color: color.muted, marginTop: 30 },
  podium: { flexDirection: "row", alignItems: "flex-start", justifyContent: "center", gap: 6, paddingTop: 10 },
  spot: { flex: 1, alignItems: "center", gap: 2 },
  spotName: { fontFamily: font.heading, fontSize: 14, color: "#fff", marginTop: 4, maxWidth: 110 },
  spotScore: { fontFamily: font.heading, fontSize: 16, color: color.gold },
  place: { position: "absolute", top: -4, left: 8, fontFamily: font.display, fontSize: 22, color: "#fff", textShadowColor: "rgba(0,0,0,0.7)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 16, backgroundColor: "rgba(20,29,64,0.9)", borderWidth: 1, borderColor: "rgba(120,150,255,0.18)" },
  rowMine: { borderColor: color.gold, borderWidth: 2 },
  rowPlace: { width: 30, textAlign: "center", fontFamily: font.display, fontSize: 18, color: color.soft },
  rowName: { fontFamily: font.bold, fontSize: 15, color: "#fff" },
  rowSub: { fontFamily: font.body, fontSize: 12, color: color.muted },
  rowScore: { fontFamily: font.heading, fontSize: 16, color: color.gold },
  youLabel: { fontFamily: font.bold, fontSize: 12, letterSpacing: 1, color: color.muted, marginBottom: 6 },
});
