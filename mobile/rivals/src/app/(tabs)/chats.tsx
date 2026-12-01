// Chats: conversations with your matches, newest first.
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Backdrop } from "@/components/fx";
import { router, useFocusEffect } from "expo-router";
import { TopBar } from "@/components/TopBar";
import { EmptyState } from "@/components/EmptyState";
import { Avatar } from "@/components/ui";
import { BrandIcon } from "@/components/brand";
import { api } from "@/lib/api";
import type { Matches } from "@/lib/types";
import { color, font } from "@/theme";

const when = (at: number) => {
  const mins = Math.floor((Date.now() - at) / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h`;
  return `${Math.floor(mins / 1440)}d`;
};

export default function Chats() {
  const [data, setData] = useState<Matches | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const res = await api<Matches>("/api/rivals/matches");
    setData(res.ok ? res : { matches: [], sent: [], unread: 0 });
  }, []);
  useFocusEffect(useCallback(() => { load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, [load]));
  const list = (data?.matches ?? []).filter((m) => m.last).sort((a, b) => (b.last!.at - a.last!.at));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top"]}>
      <Backdrop />
      <TopBar title="Chat" />
      <FlatList
        data={list}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ paddingVertical: 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor="#fff" onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={data ? <EmptyState art="gift" title="No chats yet" text="Match with someone or join a squad to start talking." action={{ label: "Find a squad", onPress: () => router.navigate({ pathname: "/(tabs)", params: { mode: "squads" } }) }} /> : undefined}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push({ pathname: "/chat/[id]", params: { id: item.id, name: item.player.name, player: item.player.id } })} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
            <Avatar src={item.player.avatar} size={54} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <BrandIcon name={item.player.platform} size={14} />
                  <Text style={{ fontFamily: font.bold, fontSize: 16, color: "#fff" }}>{item.player.name}</Text>
                </View>
                <Text style={{ fontFamily: font.body, fontSize: 12, color: color.faint }}>{when(item.last!.at)}</Text>
              </View>
              <Text numberOfLines={1} style={{ fontFamily: item.unread ? font.bold : font.body, fontSize: 14, color: item.unread ? "#fff" : color.muted }}>
                {item.last!.mine ? "You: " : ""}{item.last!.text}
              </Text>
            </View>
            {item.unread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color.red }} /> : null}
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
