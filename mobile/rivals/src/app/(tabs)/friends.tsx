// Friends: everyone you've matched with, who you've liked, and the players, clans and teams you follow.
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
import type { Matches, Player } from "@/lib/types";
import { loadFollowing, setFollow, type GroupSummary } from "@/lib/clans";
import { GroupRow } from "@/components/GroupBits";
import { color, font } from "@/theme";

export default function Friends() {
  const [data, setData] = useState<Matches | null>(null);
  const [following, setFollowing] = useState<{ players: Player[]; groups: GroupSummary[]; followers: number } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const [res, f] = await Promise.all([api<Matches>("/api/rivals/matches"), loadFollowing()]);
    setData(res.ok ? res : { matches: [], sent: [], unread: 0 });
    if (f.ok) setFollowing({ players: f.players, groups: f.groups, followers: f.followers });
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
        ListFooterComponent={
          <View style={{ gap: 18 }}>
            {data?.sent.length ? (
              <View style={{ marginTop: 18, gap: 10 }}>
                <Text style={{ fontFamily: font.bold, fontSize: 13, color: color.muted }}>YOU LIKED · WAITING FOR THEM</Text>
                {data.sent.map((p) => (
                  <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    <Avatar src={p.avatar} size={40} />
                    <Text style={{ fontFamily: font.medium, fontSize: 15, color: color.soft }}>{p.name}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {following && (following.players.length || following.groups.length || following.followers) ? (
              <View style={{ gap: 10 }}>
                <Text style={{ fontFamily: font.bold, fontSize: 13, color: color.muted }}>FOLLOWING · {following.followers} FOLLOW YOU</Text>
                {following.groups.map((g) => <GroupRow key={`${g.kind}-${g.id}`} group={g} onPress={() => router.push({ pathname: "/group/[id]", params: { id: g.id } })} />)}
                {following.players.map((p) => (
                  <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    <Avatar src={p.avatar} size={40} />
                    <Text style={{ flex: 1, fontFamily: font.medium, fontSize: 15, color: "#fff" }}>{p.name}</Text>
                    <Text onPress={async () => { await setFollow("player", p.id, false); load(); }} style={{ fontFamily: font.bold, fontSize: 13, color: color.muted }}>Unfollow</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push({ pathname: "/chat/[id]", params: { id: item.id, name: item.player.name, player: item.player.id } })}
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
