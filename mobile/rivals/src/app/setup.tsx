// Card setup: what other players see when they swipe. Also used to edit the card later.
import { useState } from "react";
import { router } from "expo-router";
import { Screen } from "@/components/Screen";
import { Choice } from "@/components/Choice";
import { Body, Button, ErrorText, Field, Title } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Group, Me, Platform, Region } from "@/lib/types";

export default function Setup() {
  const { state, setMe } = useAuth();
  const me = state.status === "signedIn" ? state.me : null;
  const first = !me?.profile;
  const [gamertag, setGamertag] = useState(me?.profile?.gamertag ?? "");
  const [platform, setPlatform] = useState<Platform>(me?.profile?.platform ?? "playstation");
  const [region, setRegion] = useState<Region>(me?.profile?.region ?? "na");
  const [groupSize, setGroup] = useState<Group>(me?.profile?.groupSize ?? "Duo");
  const [bio, setBio] = useState(me?.profile?.bio ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const res = await api<Me>("/api/rivals/me", { gamertag: gamertag.trim(), platform, region, groupSize, bio });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setMe(res);
    if (first) router.replace("/(tabs)");
    else router.back();
  };
  return (
    <Screen back={!first} title={first ? undefined : "Edit profile"}>
      {first ? <Title size={30}>Set up your card</Title> : null}
      {first ? <Body muted>This is what other players see when they swipe. You can change it any time.</Body> : null}
      <Field label="Gamertag" value={gamertag} onChangeText={setGamertag} autoCapitalize="none" maxLength={24} />
      <Choice label="Platform" value={platform} onChange={setPlatform} options={[{ value: "playstation", label: "PlayStation" }, { value: "xbox", label: "Xbox" }, { value: "steam", label: "Steam (PC)" }]} />
      <Choice label="Region" value={region} onChange={setRegion} options={[{ value: "na", label: "NA" }, { value: "eu", label: "EU" }, { value: "oce", label: "OCE" }, { value: "asia-sa", label: "Asia / SA" }]} />
      <Choice label="Group size" value={groupSize} onChange={setGroup} options={(["Solo", "Duo", "Trio", "Quad", "Zerg"] as Group[]).map((g) => ({ value: g, label: g }))} />
      <Field label="About you" hint="A line or two: how you play, when you're on." value={bio} onChangeText={setBio} multiline maxLength={160} style={{ minHeight: 80, textAlignVertical: "top", paddingTop: 12, borderRadius: 12, backgroundColor: "#18181b", borderWidth: 1, borderColor: "#27272a", color: "#fff", paddingHorizontal: 14, fontSize: 16 }} />
      <ErrorText text={error} />
      <Button label={first ? "Save and start matching" : "Save"} onPress={save} busy={busy} disabled={!gamertag.trim()} />
    </Screen>
  );
}
