// Your own card, as other players see it.
import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, Share, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Settings as Gear } from "lucide-react-native";
import { TopBar } from "@/components/TopBar";
import { PlayerCard } from "@/components/cards";
import { Button } from "@/components/ui";
import { siteUrl } from "@/lib/api";
import { loadAchievements, PLATFORM_WORD, type Achievements } from "@/lib/achievements";
import { useMe } from "@/lib/auth";
import { REGION_LABEL, type Player } from "@/lib/types";
import { color, font } from "@/theme";

export default function Profile() {
  const { me } = useMe();
  const p = me.profile!;
  const card: Player = {
    id: "me", name: p.gamertag, platform: p.platform, online: p.showOnline, bio: p.bio, country: p.country, groupSize: p.groupSize,
    region: REGION_LABEL[p.region], tags: p.tags, socials: p.socials, avatar: me.account.avatar || undefined, ...me.stats,
  };
  const page = me.account.username ? siteUrl(`/@${me.account.username}`) : "";
  const [ach, setAch] = useState<Achievements | null>(null);
  useFocusEffect(useCallback(() => { loadAchievements().then((res) => res.ok && setAch(res)); }, []));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top"]}>
      <TopBar title="Profile" right={<Pressable onPress={() => router.push("/settings")} accessibilityLabel="Settings" hitSlop={8}><Gear size={24} color="#fff" /></Pressable>} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 30 }}>
        <PlayerCard player={card} />
        {p.bio ? <Text style={{ fontFamily: font.body, fontSize: 15, color: color.soft, textAlign: "center" }}>{p.bio}</Text> : null}
        {ach && ach.recent.length ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontFamily: font.bold, fontSize: 13, color: color.muted, letterSpacing: 1 }}>RECENT ACHIEVEMENTS</Text>
            {ach.recent.slice(0, 8).map((a) => (
              <View key={`${a.platform}-${a.game}-${a.name}`} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 14, backgroundColor: color.surface }}>
                {a.icon ? <Image source={a.icon} style={{ width: 40, height: 40, borderRadius: 10 }} /> : <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: color.surface2 }} />}
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 14.5, color: "#fff" }}>{a.name}</Text>
                  <Text numberOfLines={1} style={{ fontFamily: font.body, fontSize: 12.5, color: color.muted }}>{a.game} · {PLATFORM_WORD[a.platform]}{a.rarity !== undefined && a.rarity < 10 ? ` · ${a.rarity < 1 ? "<1" : a.rarity.toFixed(1)}% of players` : ""}</Text>
                </View>
                <Text style={{ fontFamily: font.bold, color: color.red }}>+{a.points}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Button label="Connect Xbox or Steam to build your KOBA Score" kind="ghost" onPress={() => router.push("/settings")} />
        )}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button label="Edit profile" kind="ghost" style={{ flex: 1 }} onPress={() => router.push("/setup")} />
          <Button label="Settings" kind="ghost" style={{ flex: 1 }} onPress={() => router.push("/settings")} />
        </View>
        {page ? (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button label="Open my page" kind="ghost" style={{ flex: 1 }} onPress={() => Linking.openURL(page)} />
            <Button label="Share my page" style={{ flex: 1 }} onPress={() => Share.share({ message: page, url: page })} />
          </View>
        ) : (
          <Button label="Get your own page: pick a username" kind="ghost" onPress={() => router.push("/username")} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
