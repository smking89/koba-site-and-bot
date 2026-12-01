// Your own card, as other players see it.
import { useCallback, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, Share, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { Backdrop } from "@/components/fx";
import { router, useFocusEffect } from "expo-router";
import { Settings as Gear } from "lucide-react-native";
import { TopBar } from "@/components/TopBar";
import { Button, Panel } from "@/components/ui";
import { BrandIcon } from "@/components/brand";
import { assetUrl, siteUrl } from "@/lib/api";
import { loadAchievements, PLATFORM_WORD, type Achievements } from "@/lib/achievements";
import { loadStreak, MILESTONES, MILESTONE_NAME, type StreakState } from "@/lib/streak";
import { loadRewards, n, PRIZE_ICON, type CardLook, type RewardsState } from "@/lib/rewards";
import { PlayerCard, STREAK_ART, STREAK_ICON } from "@/components/cards";
import { useMe } from "@/lib/auth";
import { loadBadges, type BadgeInfo } from "@/lib/badges";
import { REGION_LABEL, type Player } from "@/lib/types";
import { color, font } from "@/theme";

/** The looks I'm wearing, as colours for my own card. */
function myLook(r: RewardsState | null): CardLook | undefined {
  if (!r) return undefined;
  const colors = (kind: keyof RewardsState["equipped"]) => r.looks.find((l) => l.id === r.equipped[kind])?.colors;
  const look = { frame: colors("frame"), name: colors("name")?.[0], ring: colors("ring"), background: colors("background") };
  return look.frame || look.name || look.ring || look.background ? look : undefined;
}

export default function Profile() {
  const { me } = useMe();
  const p = me.profile!;
  const card: Player = {
    // The card shows the KOBA username (with the capitals typed), never a platform name.
    id: "me", name: me.account.username ? (p.gamertag.toLowerCase() === me.account.username ? p.gamertag : me.account.username) : p.gamertag, platform: p.platform, online: p.showOnline, bio: p.bio, country: p.country, groupSize: p.groupSize,
    region: REGION_LABEL[p.region], tags: p.tags, socials: p.socials, avatar: me.account.avatar || undefined, ...me.stats,
  };
  const page = me.account.username ? siteUrl(`/@${me.account.username}`) : "";
  const [ach, setAch] = useState<Achievements | null>(null);
  const [streak, setStreak] = useState<StreakState | null>(null);
  const [rewards, setRewards] = useState<RewardsState | null>(null);
  const [badges, setBadges] = useState<{ all: BadgeInfo[]; earned: Set<string> } | null>(null);
  useFocusEffect(useCallback(() => {
    loadAchievements().then((res) => res.ok && setAch(res));
    loadStreak().then((res) => res.ok && setStreak(res));
    loadRewards().then((res) => res.ok && setRewards(res));
    loadBadges().then(setBadges);
  }, []));

  // Profile completion: each step is something the player can tap to do now.
  const steps = [
    { done: Boolean(me.account.avatar), label: "Add a photo", onPress: () => router.push("/photo") },
    { done: Boolean(p.bio), label: "Add a bio", onPress: () => router.push("/setup") },
    { done: Boolean(ach?.platforms.length), label: "Connect Xbox or Steam", onPress: () => router.push("/settings") },
    { done: Boolean(streak?.checkedInToday), label: "Check in today", onPress: () => router.push("/checkin") },
  ];
  const doneCount = steps.filter((x) => x.done).length;
  const weekDay = streak?.current ? ((streak.current - 1) % 7) + 1 : 0;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top"]}>
      <Backdrop />
      <TopBar title="Profile" right={<Pressable onPress={() => router.push("/settings")} accessibilityLabel="Settings" hitSlop={8}><Gear size={24} color="#fff" /></Pressable>} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 30 }}>
        <PlayerCard player={{ ...card, streak: streak?.current ?? 0, look: myLook(rewards) }} highlight onPhoto={() => router.push("/photo")} />

        {doneCount < steps.length ? (
          <Panel style={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontFamily: font.heading, fontSize: 18, color: "#fff" }}>Finish your card</Text>
              <Text style={{ fontFamily: font.bold, color: color.gold }}>{Math.round((doneCount / steps.length) * 100)}%</Text>
            </View>
            <View style={{ height: 8, borderRadius: 999, backgroundColor: "rgba(4,8,30,0.5)", overflow: "hidden" }}>
              <View style={{ width: `${(doneCount / steps.length) * 100}%`, height: "100%", borderRadius: 999, backgroundColor: color.gold }} />
            </View>
            {steps.map((step) => (
              <Pressable key={step.label} onPress={step.done ? undefined : step.onPress} disabled={step.done} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: step.done ? color.green : "transparent", borderWidth: step.done ? 0 : 2, borderColor: color.faint }}>
                  {step.done ? <Text style={{ color: "#06210f", fontFamily: font.bold, fontSize: 13 }}>✓</Text> : null}
                </View>
                <Text style={{ flex: 1, fontFamily: font.medium, fontSize: 15, color: step.done ? color.muted : "#fff", textDecorationLine: step.done ? "line-through" : "none" }}>{step.label}</Text>
                {step.done ? null : <Text style={{ fontFamily: font.bold, color: color.gold, fontSize: 13 }}>Do it</Text>}
              </Pressable>
            ))}
          </Panel>
        ) : null}
        <Pressable onPress={() => router.push("/checkin")} accessibilityRole="button" accessibilityLabel="Daily streak">
          <Panel highlight style={{ padding: 14, flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Image source={STREAK_ICON} style={{ width: 64, height: 64 }} contentFit="contain" />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ fontFamily: font.heading, fontSize: 20, color: "#fff" }}>{streak?.current ? `${streak.current}-day streak` : "Start your streak"}</Text>
              <Text style={{ fontFamily: font.body, fontSize: 13, color: "#dbe4ff" }}>
                {streak?.current ? `Day ${weekDay} of 7. ` : ""}
                {streak?.checkedInToday
                  ? streak.nextMilestone
                    ? `${streak.nextMilestone - streak.current} more day${streak.nextMilestone - streak.current === 1 ? "" : "s"}: ${MILESTONE_NAME[streak.nextMilestone]}`
                    : "Every milestone reached."
                  : "Tap to check in today."}
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {MILESTONES.map((m) => (
                  <Image key={m} source={STREAK_ART(m)} accessibilityLabel={`${MILESTONE_NAME[m]}${streak?.milestones?.[String(m) as "3"] ? "" : " (locked)"}`}
                    style={{ width: 30, height: 30, opacity: streak?.milestones?.[String(m) as "3"] ? 1 : 0.25 }} contentFit="contain" />
                ))}
              </View>
            </View>
          </Panel>
        </Pressable>
        <Pressable onPress={() => router.push("/rewards")} accessibilityRole="button" accessibilityLabel="Rewards">
          <Panel style={{ padding: 14, flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Image source={PRIZE_ICON.coin} style={{ width: 52, height: 52 }} contentFit="contain" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontFamily: font.heading, fontSize: 20, color: color.gold }}>{n(rewards?.points ?? 0)} KOBA Points</Text>
              <Text style={{ fontFamily: font.body, fontSize: 13, color: "#dbe4ff" }}>
                {[rewards?.spins ? `${rewards.spins} free spin${rewards.spins === 1 ? "" : "s"}` : "", rewards?.boosts ? `${rewards.boosts} boost${rewards.boosts === 1 ? "" : "s"}` : "", rewards?.shields ? `${rewards.shields} shield${rewards.shields === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") || "Rewards, card looks and the wheel"}
              </Text>
            </View>
            {rewards?.spins ? <Button label="Spin" kind="gold" style={{ minWidth: 84 }} onPress={() => router.push("/spin")} /> : <Text style={{ fontFamily: font.bold, color: color.gold, fontSize: 13 }}>Open</Text>}
          </Panel>
        </Pressable>
        {badges ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontFamily: font.bold, fontSize: 13, color: color.muted, letterSpacing: 1 }}>BADGES · {badges.earned.size} OF {badges.all.length}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
              {[...badges.all].sort((a, b) => Number(badges.earned.has(b.id)) - Number(badges.earned.has(a.id)) || a.tier - b.tier).map((b) => (
                <Pressable key={b.id} onPress={() => Alert.alert(b.name, `${b.how}${badges.earned.has(b.id) ? "" : "\n\nNot earned yet."}`)} style={{ alignItems: "center", width: 64 }} accessibilityLabel={`${b.name}${badges.earned.has(b.id) ? "" : ", locked"}`}>
                  <Image source={assetUrl(b.art)} style={{ width: 52, height: 52, opacity: badges.earned.has(b.id) ? 1 : 0.22 }} contentFit="contain" />
                  <Text numberOfLines={1} style={{ fontFamily: font.medium, fontSize: 10.5, color: badges.earned.has(b.id) ? color.soft : color.faint, marginTop: 4 }}>{b.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
        {p.bio ? <Text style={{ fontFamily: font.body, fontSize: 15, color: color.soft, textAlign: "center" }}>{p.bio}</Text> : null}
        {ach && ach.recent.length ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontFamily: font.bold, fontSize: 13, color: color.muted, letterSpacing: 1 }}>RECENT ACHIEVEMENTS</Text>
            {ach.recent.slice(0, 8).map((a) => (
              <View key={`${a.platform}-${a.game}-${a.name}`} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 14, backgroundColor: color.surface }}>
                {a.icon ? <Image source={a.icon} style={{ width: 40, height: 40, borderRadius: 10 }} /> : (
                  <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: color.surface2, alignItems: "center", justifyContent: "center" }}>
                    <BrandIcon name={a.platform} size={22} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 14.5, color: "#fff" }}>{a.name}</Text>
                  <Text numberOfLines={1} style={{ fontFamily: font.body, fontSize: 12.5, color: color.muted }}><BrandIcon name={a.platform} size={11} /> {a.game} · {PLATFORM_WORD[a.platform]}{a.rarity !== undefined && a.rarity < 10 ? ` · ${a.rarity < 1 ? "<1" : a.rarity.toFixed(1)}% of players` : ""}</Text>
                </View>
                <Text style={{ fontFamily: font.bold, color: color.red }}>+{a.points}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text onPress={() => router.push("/settings")} accessibilityRole="link" style={{ textAlign: "center", fontFamily: font.medium, fontSize: 14, color: color.soft, paddingVertical: 4 }}>
            Connect <Text style={{ color: color.gold, fontFamily: font.bold }}>Xbox</Text> or <Text style={{ color: color.gold, fontFamily: font.bold }}>Steam</Text> to start your KOBA Score
          </Text>
        )}
        <Button label={me.account.avatar ? "Change picture" : "Add a picture"} kind="ghost" onPress={() => router.push("/photo")} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button label="Edit card" kind="ghost" style={{ flex: 1 }} onPress={() => router.push("/setup")} />
          <Button label="Settings" kind="ghost" style={{ flex: 1 }} onPress={() => router.push("/settings")} />
        </View>
        {page ? (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button label="View my page" kind="ghost" style={{ flex: 1 }} onPress={() => Linking.openURL(page)} />
            <Button label="Share my page" kind="ghost" style={{ flex: 1 }} onPress={() => Share.share({ message: page, url: page })} />
          </View>
        ) : (
          <Button label="Pick a username for your page" kind="ghost" onPress={() => router.push("/username")} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
