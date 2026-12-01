// Card setup: what other players see when they swipe. Also used to edit the card later.
import { useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { Camera } from "lucide-react-native";
import { Screen } from "@/components/Screen";
import { Choice } from "@/components/Choice";
import { Avatar, Body, Button, ErrorText, Field, Title } from "@/components/ui";
import { color, font } from "@/theme";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Group, Me, Platform, Region } from "@/lib/types";

export default function Setup() {
  const { state, setMe } = useAuth();
  const me = state.status === "signedIn" ? state.me : null;
  // First setup, or a player from before usernames who still needs to pick one.
  const first = !me?.profile || !me?.account.username;
  // The username is the name on the card and the player's page (koba.games/@username). Players sign in with Xbox or
  // Discord, so it starts from that name, cleaned up to letters, numbers and underscores.
  const suggested = (me?.profile?.gamertag || me?.account.name || "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 20);
  const [username, setUsername] = useState(me?.account.username ? (me.profile?.gamertag && me.profile.gamertag.toLowerCase() === me.account.username ? me.profile.gamertag : me.account.username) : suggested);
  const [platform, setPlatform] = useState<Platform>(me?.profile?.platform ?? "playstation");
  const [region, setRegion] = useState<Region>(me?.profile?.region ?? "na");
  const [groupSize, setGroup] = useState<Group>(me?.profile?.groupSize ?? "Duo");
  const [bio, setBio] = useState(me?.profile?.bio ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const name = username.trim().replace(/^@/, "");
    // Reserve the username first (it must be free); then save the card, keeping the capitals for display.
    if (name.toLowerCase() !== me?.account.username) {
      const taken = await api<{ username: string }>("/api/auth/username", { username: name });
      if (!taken.ok) {
        setBusy(false);
        return setError(taken.error);
      }
    }
    const res = await api<Me>("/api/rivals/me", { gamertag: name, platform, region, groupSize, bio });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setMe(res);
    if (first) router.replace("/(tabs)");
    else router.back();
  };
  return (
    <Screen back={!first} title={first ? undefined : "Edit card"}>
      {first ? null : (
        <Pressable onPress={() => router.push("/photo")} accessibilityRole="button" accessibilityLabel="Change your picture" style={{ alignItems: "center", gap: 8 }}>
          <View>
            <Avatar src={me?.account.avatar} size={96} />
            <View style={{ position: "absolute", right: -2, bottom: -2, width: 32, height: 32, borderRadius: 16, backgroundColor: color.gold, borderWidth: 3, borderColor: color.bg, alignItems: "center", justifyContent: "center" }}>
              <Camera size={16} color="#3b1d00" strokeWidth={2.5} />
            </View>
          </View>
          <Text style={{ fontFamily: font.bold, fontSize: 15, color: color.gold }}>Change picture</Text>
        </Pressable>
      )}
      {first ? <Title size={30}>Set up your card</Title> : null}
      {first ? <Body muted>This is what other players see when they swipe. You can change it any time.</Body> : null}
      <Field label="Username" hint={`3 to 20 letters, numbers or underscores. Your page: koba.games/@${username.trim().replace(/^@/, "").toLowerCase() || "username"}`} value={username} onChangeText={(t) => { setUsername(t); setError(""); }} autoCapitalize="none" autoCorrect={false} maxLength={21} />
      <Choice label="Platform" value={platform} onChange={setPlatform} options={[{ value: "playstation", label: "PlayStation" }, { value: "xbox", label: "Xbox" }, { value: "steam", label: "Steam (PC)" }]} />
      <Choice label="Region" value={region} onChange={setRegion} options={[{ value: "na", label: "NA" }, { value: "eu", label: "EU" }, { value: "oce", label: "OCE" }, { value: "asia-sa", label: "Asia / SA" }]} />
      <Choice label="Group size" value={groupSize} onChange={setGroup} options={(["Solo", "Duo", "Trio", "Quad", "Zerg"] as Group[]).map((g) => ({ value: g, label: g }))} />
      <Field label="About you" hint="A line or two: how you play, when you're on." value={bio} onChangeText={setBio} multiline maxLength={160} style={{ minHeight: 80, textAlignVertical: "top", paddingTop: 12, borderRadius: 12, backgroundColor: "#18181b", borderWidth: 1, borderColor: "#27272a", color: "#fff", paddingHorizontal: 14, fontSize: 16 }} />
      <ErrorText text={error} />
      <Button label={first ? "Save and start matching" : "Save"} onPress={save} busy={busy} disabled={username.trim().replace(/^@/, "").length < 3} />
    </Screen>
  );
}
