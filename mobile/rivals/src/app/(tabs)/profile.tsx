// Your own card, as other players see it.
import { Linking, Pressable, ScrollView, Share, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Settings as Gear } from "lucide-react-native";
import { TopBar } from "@/components/TopBar";
import { PlayerCard } from "@/components/cards";
import { Button } from "@/components/ui";
import { siteUrl } from "@/lib/api";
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
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top"]}>
      <TopBar title="Profile" right={<Pressable onPress={() => router.push("/settings")} accessibilityLabel="Settings" hitSlop={8}><Gear size={24} color="#fff" /></Pressable>} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 30 }}>
        <PlayerCard player={card} />
        {p.bio ? <Text style={{ fontFamily: font.body, fontSize: 15, color: color.soft, textAlign: "center" }}>{p.bio}</Text> : null}
        <Text style={{ fontFamily: font.body, fontSize: 13, color: color.faint, textAlign: "center" }}>Your stats fill in once your game account is linked to a KOBA server.</Text>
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
