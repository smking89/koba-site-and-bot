// Friends: everyone you've matched with, and who you've liked.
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

export default function Friends() {
  const [data, setData] = useState<Matches | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const res = await api<Matches>("/api/rivals/matches");
    setData(res.ok ? res : { matches: [], sent: [], unread: 0 });
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top"]}>
      <Backdrop />
      <TopBar title="Friends" />
      <FlatList
        data={data?.matches ?? []}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor="#fff" onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={data ? <EmptyState art="gem" title="No teammates yet" text="Swipe right on players you'd run with. When they swipe right too, they show up here." action={{ label: "Start swiping", onPress: () => router.navigate("/(tabs)") }} /> : undefined}
        ListFooterComponent={data?.sent.length ? (
          <View style={{ marginTop: 18, gap: 10 }}>
            <Text style={{ fontFamily: font.bold, fontSize: 13, color: color.muted }}>YOU LIKED · WAITING FOR THEM</Text>
            {data.sent.map((p) => (
              <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Avatar src={p.avatar} size={40} />
                <Text style={{ fontFamily: font.medium, fontSize: 15, color: color.soft }}>{p.name}</Text>
              </View>
            ))}
          </View>
        ) : undefined}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push({ pathname: "/chat/[id]", params: { id: item.id, name: item.player.name } })}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: color.surface, borderWidth: 1, borderColor: color.border }}>
            <Avatar src={item.player.avatar} size={52} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <BrandIcon name={item.player.platform} size={14} />
                <Text style={{ fontFamily: font.bold, fontSize: 16, color: "#fff" }}>{item.player.name}</Text>
              </View>
              <Text style={{ fontFamily: font.body, fontSize: 13, color: color.muted }}>{item.player.region} · {item.player.groupSize}</Text>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
