// Start a clan or team, or (leader) edit one: name, tag, about, region, size and picture.
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Screen } from "@/components/Screen";
import { Choice } from "@/components/Choice";
import { Button, ErrorText, Field } from "@/components/ui";
import { GroupCrest } from "@/components/GroupBits";
import { buzz } from "@/components/fx";
import { createGroup, GROUP_CAP, groupAction, KIND_WORD, loadGroup, type GroupKind } from "@/lib/clans";
import { pickSquareImage } from "@/lib/photo";
import type { Region } from "@/lib/types";
import { color, font } from "@/theme";

export default function EditGroup() {
  const params = useLocalSearchParams<{ id?: string; kind?: GroupKind }>();
  const editing = Boolean(params.id);
  const [kind, setKind] = useState<GroupKind>(params.kind === "team" ? "team" : "clan");
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const [about, setAbout] = useState("");
  const [region, setRegion] = useState<Region>("na");
  const [cap, setCap] = useState(String(GROUP_CAP[params.kind === "team" ? "team" : "clan"]));
  const [avatar, setAvatar] = useState<string | undefined>();
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!params.id) return;
    loadGroup(params.id).then((r) => {
      if (!r.ok) return setError(r.error);
      const g = r.group;
      setKind(g.kind); setName(g.name); setTag(g.tag); setAbout(g.about); setRegion(g.regionKey as Region); setCap(String(g.cap)); setAvatar(g.avatar);
    });
  }, [params.id]);
  const word = KIND_WORD[kind];
  const save = async () => {
    setBusy(true); setError("");
    const body = { kind, name: name.trim(), tag: tag.trim(), about: about.trim(), region, cap: Math.min(GROUP_CAP[kind], Number(cap) || GROUP_CAP[kind]) };
    const res = editing ? await groupAction(params.id!, "update", { ...body, ...(picked ? { avatar: picked } : {}) }) : await createGroup(body);
    if (res.ok && !editing && picked && res.group) await groupAction(res.group.id, "update", { avatar: picked });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    buzz.win();
    router.back();
  };
  return (
    <Screen title={editing ? `Edit ${word.one}` : `Start a ${word.one}`}>
      {!editing ? <Choice label="What are you starting?" value={kind} onChange={(k) => { setKind(k); setCap(String(GROUP_CAP[k])); }} options={[{ value: "clan", label: "Clan" }, { value: "team", label: "Team" }]} /> : null}
      <Pressable onPress={async () => { const img = await pickSquareImage(); if (img) setPicked(img); }} style={{ alignItems: "center", gap: 6 }} accessibilityRole="button" accessibilityLabel={`Pick a ${word.one} picture`}>
        <GroupCrest kind={kind} avatar={picked ?? avatar} tag={tag.trim().toUpperCase() || "TAG"} size={96} />
        <Text style={{ fontFamily: font.bold, fontSize: 14, color: color.gold }}>{picked || avatar ? "Change picture" : "Add a picture"}</Text>
      </Pressable>
      <Field label={`${word.One} name`} value={name} onChangeText={setName} maxLength={24} hint="3 to 24 characters." />
      <Field label="Tag" value={tag} onChangeText={(t) => setTag(t.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 5))} autoCapitalize="characters" hint={`2 to 5 letters or numbers, shown like [${tag || "TAG"}].`} />
      <Field label="About" value={about} onChangeText={setAbout} maxLength={200} multiline hint="Optional. How you play, when you're on." style={{ minHeight: 70, textAlignVertical: "top", paddingTop: 12 }} />
      <Choice label="Region" value={region} onChange={setRegion} options={[{ value: "na", label: "NA" }, { value: "eu", label: "EU" }, { value: "oce", label: "OCE" }, { value: "asia-sa", label: "Asia / SA" }]} />
      <View style={{ gap: 6 }}>
        <Field label="Size" value={cap} onChangeText={(t) => setCap(t.replace(/\D/g, "").slice(0, 2))} keyboardType="number-pad" hint={`How many players can join: 2 to ${GROUP_CAP[kind]}.`} />
      </View>
      <ErrorText text={error} />
      <Button label={editing ? "Save" : `Start ${word.one}`} kind="red" busy={busy} disabled={name.trim().length < 3 || tag.length < 2} onPress={save} />
    </Screen>
  );
}
