import { useCallback, useEffect, useState, type ReactNode } from "react";
import { onSoundPrefs, setSoundPrefs, soundPrefs } from "@/lib/sound";
import { Alert, Linking, Pressable, Switch, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { BrandIcon } from "@/components/brand";
import { Avatar } from "@/components/ui";
import { Screen } from "@/components/Screen";
import { downloadMyData } from "@/lib/account";
import { connectPlatform, disconnectPlatform, loadAchievements, refreshAchievements, type Achievements } from "@/lib/achievements";
import { api, siteUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Me } from "@/lib/types";
import { color, font } from "@/theme";

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontFamily: font.medium, fontSize: 13, color: color.muted }}>{label}</Text>
      <View style={{ borderRadius: 14, backgroundColor: color.surface, borderWidth: 1, borderColor: color.border, overflow: "hidden" }}>{children}</View>
    </View>
  );
}

function Row({ label, value, onPress, danger, right, icon }: { label: string; value?: string; onPress?: () => void; danger?: boolean; right?: ReactNode; icon?: ReactNode }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ minHeight: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 10, borderBottomWidth: 1, borderBottomColor: color.border }}>
      {icon}
      <Text style={{ flex: 1, fontFamily: font.body, fontSize: 16, color: danger ? color.red : "#fff" }}>{label}</Text>
      {value ? <Text numberOfLines={1} style={{ maxWidth: "55%", fontFamily: font.body, fontSize: 14, color: color.muted }}>{value}</Text> : null}
      {right ?? (onPress ? <ChevronRight size={20} color={color.faint} /> : null)}
    </Pressable>
  );
}

export default function Settings() {
  const { state, setMe, signOut } = useAuth();
  const [dataNote, setDataNote] = useState("");
  const [sound, setSound] = useState(soundPrefs);
  useEffect(() => onSoundPrefs(setSound), []);
  // Tester accounts (KOBA_TESTERS on the server) get a Test tools screen.
  const [tester, setTester] = useState(false);
  useEffect(() => { api<{ tester: boolean }>("/api/test").then((r) => setTester(r.ok && r.tester)); }, []);
  const [ach, setAch] = useState<Achievements | null>(null);
  const [connecting, setConnecting] = useState<"steam" | "xbox" | null>(null);
  useFocusEffect(useCallback(() => { loadAchievements().then((res) => res.ok && setAch(res)); }, []));
  const platformRow = (platform: "steam" | "xbox") => {
    const linked = ach?.platforms.find((p) => p.platform === platform);
    const label = platform === "steam" ? "Steam" : "Xbox";
    // Show which account is connected (the gamertag or Steam name), so a wrong account is easy to spot.
    const value = connecting === platform ? "Opening…" : linked ? `${linked.name ? `${linked.name} · ` : ""}${linked.problem ? "Check this" : `${linked.unlocked.toLocaleString("en-US")} unlocked`}` : "Connect";
    const wrongAccountHelp = platform === "xbox"
      ? "\n\nWrong gamertag? Disconnect, connect again, and on Microsoft's page choose \"Use another account\". Sign in with the email your Xbox uses (on your Xbox: Settings > Account)."
      : "";
    const connect = async () => {
      setConnecting(platform);
      const res = await connectPlatform(platform);
      setConnecting(null);
      if (res.ok) setAch(res);
    };
    const manage = () =>
      Alert.alert(`${label}${linked?.name ? ` · ${linked.name}` : ""}`, `${linked?.problem ?? `${linked?.games ?? 0} games, ${linked?.unlocked ?? 0} achievements, ${linked?.points ?? 0} points in your KOBA Score.`}${wrongAccountHelp}`, [
        { text: "Check for new achievements", onPress: async () => { await refreshAchievements(); setTimeout(() => loadAchievements().then((r) => r.ok && setAch(r)), 2500); } },
        { text: `Disconnect ${label}`, style: "destructive", onPress: async () => { const r = await disconnectPlatform(platform); if (r.ok) setAch(r); } },
        { text: "Cancel", style: "cancel" },
      ]);
    return <Row key={platform} label={label} value={value} onPress={linked ? manage : connect} icon={<BrandIcon name={platform} size={20} />} />;
  };
  if (state.status !== "signedIn") return null;
  const { me } = state;
  const toggle = async (key: "discoverable" | "showOnline" | "allowFollows" | "leaderboard" | "groupInvites", value: boolean | string) => {
    const res = await api<Me>("/api/rivals/me", { [key]: value });
    if (res.ok) setMe(res);
  };
  const onWeb = (path: string) => () => Linking.openURL(siteUrl(path));
  return (
    <Screen title="Settings">
      <Group label="Account">
        <Row label="Your picture" value={me.account.avatar ? "Change" : "Add"} onPress={() => router.push("/photo")} icon={<Avatar src={me.account.avatar} size={28} />} />
        <Row label="Edit card" onPress={() => router.push("/setup")} />
        <Row label="Username" value={me.account.username ? `@${me.account.username}` : "Not set"} onPress={() => router.push("/username")} />
        <Row label="Email" value={me.account.email || "Not set"} />
        <Row label="KOBA ID" value={me.account.kobaId} />
      </Group>
      <Group label={`KOBA Score${ach ? ` · ${ach.score.toLocaleString("en-US")}` : ""}`}>
        {platformRow("xbox")}
        {platformRow("steam")}
      </Group>
      <Text style={{ fontFamily: font.body, fontSize: 12.5, color: color.faint, marginTop: -8 }}>
        {"Connect your accounts and every achievement you've unlocked adds to your KOBA Score. Rare ones count for more."}
      </Text>
      {me.profile ? (
        <Group label="Privacy">
          <Row label="Show me in matchmaking" right={<Switch value={me.profile.discoverable} onValueChange={(v) => toggle("discoverable", v)} trackColor={{ true: color.green }} />} />
          <Row label="Show when I'm online" right={<Switch value={me.profile.showOnline} onValueChange={(v) => toggle("showOnline", v)} trackColor={{ true: color.green }} />} />
          <Row label="Let players follow me" right={<Switch value={me.profile.allowFollows !== false} onValueChange={(v) => toggle("allowFollows", v)} trackColor={{ true: color.green }} />} />
          <Row label="Show me on leaderboards" right={<Switch value={me.profile.leaderboard !== false} onValueChange={(v) => toggle("leaderboard", v)} trackColor={{ true: color.green }} />} />
          <Row label="Clan and team invites" value={me.profile.groupInvites === "nobody" ? "Nobody" : "Everyone"}
            onPress={() => toggle("groupInvites", me.profile?.groupInvites === "nobody" ? "everyone" : "nobody")} />
          <Row label="Blocked players" onPress={() => router.push("/blocked")} />
        </Group>
      ) : null}
      {tester ? (
        <Group label="Testing">
          <Row label="Test tools" value="Points, spins, streaks, GIFs" onPress={() => router.push("/test-tools")} />
        </Group>
      ) : null}
      <Group label="Sound">
        <Row label="Music" right={<Switch value={sound.music} onValueChange={(v) => setSoundPrefs({ music: v })} trackColor={{ true: color.green }} />} />
        <Row label="Sound effects" right={<Switch value={sound.effects} onValueChange={(v) => setSoundPrefs({ effects: v })} trackColor={{ true: color.green }} />} />
      </Group>
      <Group label="Your data">
        <Row label="Download my data" value={dataNote} onPress={async () => { setDataNote("Preparing…"); setDataNote((await downloadMyData()) ?? ""); }} />
        <Row label="Deactivate account" onPress={() => router.push({ pathname: "/close-account", params: { kind: "deactivate" } })} />
        <Row label="Delete account" danger onPress={() => router.push({ pathname: "/close-account", params: { kind: "delete" } })} />
      </Group>
      <Group label="Help and legal">
        <Row label="Terms" onPress={onWeb("/terms")} />
        <Row label="Privacy Policy" onPress={onWeb("/privacy")} />
        <Row label="Code of Conduct" onPress={onWeb("/coc")} />
        <Row label="Contact support" onPress={() => Linking.openURL("mailto:support@koba.games")} />
      </Group>
      <Group label="">
        <Row label="Log out" danger onPress={async () => { await signOut(); router.replace("/welcome"); }} />
      </Group>
    </Screen>
  );
}
