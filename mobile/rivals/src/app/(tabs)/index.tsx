// Matchmaking: swipe on teammates, or on servers.
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, LayoutAnimation, Pressable, StyleSheet, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { TopBar } from "@/components/TopBar";
import { EmptyDeck, SwipeDeck } from "@/components/SwipeDeck";
import { MAP_EASE, PlayerCard, ServerCard } from "@/components/cards";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import type { Player, Server } from "@/lib/types";
import { LinearGradient } from "expo-linear-gradient";
import { color, font, gloss } from "@/theme";

type Mode = "rivals" | "servers";

export default function Matchmaking() {
  const [mode, setMode] = useState<Mode>("rivals");
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [servers, setServers] = useState<Server[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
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

  const serverDeck = (servers ?? []).filter((s) => !skipped.includes(s.id));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top"]}>
      <TopBar title="Matchmaking" />
      <View style={{ flexDirection: "row", marginHorizontal: 16, padding: 4, borderRadius: 999, backgroundColor: "#0e1648", borderWidth: 2, borderColor: color.gold }}>
        {(["rivals", "servers"] as Mode[]).map((m) => (
          <Pressable key={m} onPress={() => setMode(m)} style={{ flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: "center", overflow: "hidden" }} accessibilityRole="tab" accessibilityState={{ selected: mode === m }}>
            {mode === m ? <LinearGradient colors={gloss.blue} style={StyleSheet.absoluteFill} /> : null}
            <Text style={{ fontFamily: font.heading, fontSize: 14, color: mode === m ? "#fff" : color.muted }}>{m === "rivals" ? "TEAMMATES" : "SERVERS"}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor="#fff" onRefresh={async () => { setRefreshing(true); await load(); setSkipped([]); setRefreshing(false); }} />}
        scrollEventThrottle={64}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          if (Math.abs(y - lastY.current) > 36) { lastY.current = y; LayoutAnimation.configureNext(MAP_EASE); setScrollTick((t) => t + 1); }
        }}
      >
        {mode === "rivals" ? (
          players === null ? null : (
            <SwipeDeck
              entries={players}
              keyOf={(p) => p.id}
              render={(p) => <PlayerCard player={p} />}
              onDecide={swipe}
              yesLabel="MATCH"
              noLabel="PASS"
              empty={<EmptyDeck title="You've seen everyone for now" text="New players join all the time. Pull down to check again." action={<Button label="Check again" kind="ghost" onPress={load} style={{ marginTop: 14, paddingHorizontal: 28 }} />} />}
            />
          )
        ) : servers === null ? null : (
          <SwipeDeck
            entries={serverDeck}
            keyOf={(s) => s.id}
            render={(s) => <ServerCard server={s} now={now} scrollTick={scrollTick} onJoin={(server) => Alert.alert(server.name, server.connect || "Search for this server in Rust to join.")} />}
            onDecide={(s, yes) => { if (yes) Alert.alert(s.name, s.connect || "Search for this server in Rust to join."); setSkipped((list) => [...list, s.id]); }}
            yesLabel="JOIN"
            noLabel="SKIP"
            empty={<EmptyDeck title="No more servers" text="Servers listed by their owners show up here." action={<Button label="Start over" kind="ghost" onPress={() => setSkipped([])} style={{ marginTop: 14, paddingHorizontal: 28 }} />} />}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
