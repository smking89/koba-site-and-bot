import { useState, type ReactNode } from "react";
import { Linking, Pressable, Switch, Text, View } from "react-native";
import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Screen } from "@/components/Screen";
import { downloadMyData } from "@/lib/account";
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

function Row({ label, value, onPress, danger, right }: { label: string; value?: string; onPress?: () => void; danger?: boolean; right?: ReactNode }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ minHeight: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 10, borderBottomWidth: 1, borderBottomColor: color.border }}>
      <Text style={{ flex: 1, fontFamily: font.body, fontSize: 16, color: danger ? color.red : "#fff" }}>{label}</Text>
      {value ? <Text numberOfLines={1} style={{ maxWidth: "55%", fontFamily: font.body, fontSize: 14, color: color.muted }}>{value}</Text> : null}
      {right ?? (onPress ? <ChevronRight size={20} color={color.faint} /> : null)}
    </Pressable>
  );
}

export default function Settings() {
  const { state, setMe, signOut } = useAuth();
  const [dataNote, setDataNote] = useState("");
  if (state.status !== "signedIn") return null;
  const { me } = state;
  const toggle = async (key: "discoverable" | "showOnline", value: boolean) => {
    const res = await api<Me>("/api/rivals/me", { [key]: value });
    if (res.ok) setMe(res);
  };
  const onWeb = (path: string) => () => Linking.openURL(siteUrl(path));
  return (
    <Screen title="Settings">
      <Group label="Account">
        <Row label="Edit profile" onPress={() => router.push("/setup")} />
        <Row label="Username" value={me.account.username ? `@${me.account.username}` : "Not set"} onPress={() => router.push("/username")} />
        <Row label="Email" value={me.account.email || "Not set"} />
        <Row label="KOBA ID" value={me.account.kobaId} />
      </Group>
      {me.profile ? (
        <Group label="Privacy">
          <Row label="Show me in matchmaking" right={<Switch value={me.profile.discoverable} onValueChange={(v) => toggle("discoverable", v)} trackColor={{ true: color.green }} />} />
          <Row label="Show when I'm online" right={<Switch value={me.profile.showOnline} onValueChange={(v) => toggle("showOnline", v)} trackColor={{ true: color.green }} />} />
        </Group>
      ) : null}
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
