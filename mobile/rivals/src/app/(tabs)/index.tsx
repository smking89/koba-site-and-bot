// Matchmaking: swipe on teammates (with featured servers every few cards), or find a squad.
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, LayoutAnimation, Pressable, StyleSheet, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { TopBar } from "@/components/TopBar";
import { EmptyDeck, SwipeDeck } from "@/components/SwipeDeck";
import { MAP_EASE, PlayerCard, ServerCard } from "@/components/cards";
import { Button } from "@/components/ui";
import { Squads } from "@/components/Squads";
import { api } from "@/lib/api";
import type { Player, Server } from "@/lib/types";
import { LinearGradient } from "expo-linear-gradient";
import { color, font, gloss } from "@/theme";

type Mode = "rivals" | "squads";
/** A card in the Teammates deck: a player, or every few players a featured server. */
type Entry = { kind: "player"; player: Player } | { kind: "server"; server: Server };
const SERVER_EVERY = 4;

export default function Matchmaking() {
  const [mode, setMode] = useState<Mode>("rivals");
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [servers, setServers] = useState<Server[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  /** Players swiped since the deck loaded. */
  const [seen, setSeen] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [scrollTick, setScrollTick] = useState(0);
  const lastY = useRef(0);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const [deck, list] = await Promise.all([api<{ players: Player[] }>("/api/rivals/deck?family=all"), api<{ servers: Server[] }>("/api/rivals/servers")]);
    setPlayers(deck.ok ? deck.players : []);
    setServers(list.ok ? list.servers : []);
  }, []);
  useEffect(() => {
    let alive = true;
    Promise.all([api<{ players: Player[] }>("/api/rivals/deck?family=all"), api<{ servers: Server[] }>("/api/rivals/servers")]).then(([deck, list]) => {
      if (!alive) return;
      setPlayers(deck.ok ? deck.players : []);
      setServers(list.ok ? list.servers : []);
    });
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    return () => { alive = false; clearInterval(clock); };
  }, []);

  const swipe = async (player: Player, like: boolean) => {
    setPlayers((list) => (list ?? []).filter((p) => p.id !== player.id));
    const res = await api<{ matchId?: string }>("/api/rivals/swipe", { id: player.id, like });
    if (res.ok && res.matchId) {
      Alert.alert("It's a match", `You and ${player.name} both want to run it. Say hi.`, [
        { text: "Later" },
        { text: "Send a message", onPress: () => router.push({ pathname: "/chat/[id]", params: { id: res.matchId!, name: player.name } }) },
      ]);
    }
  };

  // Featured servers (owners' listings) slot in after every few players, each shown once until refreshed.
  // Positions count from the cards already swiped (seen players, decided servers), so a server reaches the top
  // after every SERVER_EVERY players instead of always sitting a few cards away.
  const serverQueue = (servers ?? []).filter((s) => !skipped.includes(s.id));
  const deck: Entry[] = [];
  let placed = 0;
  (players ?? []).forEach((player, i) => {
    const position = seen + i;
    if (position > 0 && position % SERVER_EVERY === 0 && position / SERVER_EVERY > skipped.length + placed && serverQueue[placed]) {
      deck.push({ kind: "server", server: serverQueue[placed] });
      placed += 1;
    }
    deck.push({ kind: "player", player });
  });
  const [squadKey, setSquadKey] = useState(0);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top"]}>
      <TopBar title="Matchmaking" />
      <View style={{ flexDirection: "row", marginHorizontal: 16, padding: 4, borderRadius: 999, backgroundColor: "#0c1230", borderWidth: 1, borderColor: color.border }}>
        {(["rivals", "squads"] as Mode[]).map((m) => (
          <Pressable key={m} onPress={() => setMode(m)} style={{ flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: "center", overflow: "hidden" }} accessibilityRole="tab" accessibilityState={{ selected: mode === m }}>
            {mode === m ? <LinearGradient colors={gloss.red} style={StyleSheet.absoluteFill} /> : null}
            <Text style={{ fontFamily: font.heading, fontSize: 14, color: mode === m ? "#fff" : color.muted }}>{m === "rivals" ? "TEAMMATES" : "SQUADS"}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor="#fff" onRefresh={async () => { setRefreshing(true); await load(); setSkipped([]); setSeen(0); setSquadKey((k) => k + 1); setRefreshing(false); }} />}
        scrollEventThrottle={64}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          if (Math.abs(y - lastY.current) > 36) { lastY.current = y; LayoutAnimation.configureNext(MAP_EASE); setScrollTick((t) => t + 1); }
        }}
      >
        {mode === "rivals" ? (
          players === null ? null : (
            <SwipeDeck
              entries={deck}
              keyOf={(e) => (e.kind === "player" ? `p-${e.player.id}` : `s-${e.server.id}`)}
              render={(e) =>
                e.kind === "player" ? (
                  <PlayerCard player={e.player} />
                ) : (
                  <View style={{ gap: 6 }}>
                    <Text style={{ fontFamily: font.bold, fontSize: 12, letterSpacing: 1, color: color.gold }}>FEATURED SERVER</Text>
                    <ServerCard server={e.server} now={now} scrollTick={scrollTick} onJoin={(server) => Alert.alert(server.name, server.connect || "Search for this server in your game to join.")} />
                  </View>
                )
              }
              onDecide={(e, yes) => {
                if (e.kind === "player") {
                  setSeen((n) => n + 1);
                  return swipe(e.player, yes);
                }
                if (yes) Alert.alert(e.server.name, e.server.connect || "Search for this server in your game to join.");
                setSkipped((list) => [...list, e.server.id]);
              }}
              yesLabel="MATCH"
              noLabel="PASS"
              empty={<EmptyDeck title="You've seen everyone for now" text="New players join all the time. Pull down to check again, or try Squads." action={<Button label="Check again" kind="ghost" onPress={load} style={{ marginTop: 14, paddingHorizontal: 28 }} />} />}
            />
          )
        ) : (
          <Squads refreshKey={squadKey} now={now} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
