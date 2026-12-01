// Choose your picture: the one from a connected account (Discord, Steam, Xbox; PlayStation soon) or your own upload.
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { ImagePlus } from "lucide-react-native";
import { Screen } from "@/components/Screen";
import { Avatar, ErrorText } from "@/components/ui";
import { BrandIcon } from "@/components/brand";
import { PopIn, buzz } from "@/components/fx";
import { useAuth } from "@/lib/auth";
import { loadPictures, pickAndUploadPhoto, choosePicture, type PictureSource } from "@/lib/photo";
import { color, font } from "@/theme";

const SOURCES: { source: Exclude<PictureSource, "playstation">; label: string; how: string }[] = [
  { source: "discord", label: "Discord", how: "Sign in with Discord once to use it" },
  { source: "xbox", label: "Xbox", how: "Connect Xbox in Settings" },
  { source: "steam", label: "Steam", how: "Connect Steam in Settings" },
];

export default function Photo() {
  const { state, refresh } = useAuth();
  const [options, setOptions] = useState<Partial<Record<PictureSource, string>>>({});
  const [busy, setBusy] = useState<PictureSource | "upload" | null>(null);
  const [error, setError] = useState("");
  useFocusEffect(useCallback(() => {
    loadPictures().then((res) => res.ok && setOptions(Object.fromEntries(res.options.map((o) => [o.source, o.url]))));
  }, []));
  const current = state.status === "signedIn" ? state.me.account.avatar : undefined;

  const done = async () => {
    buzz.win();
    await refresh();
    if (router.canGoBack()) router.back();
  };
  const pick = async (source: PictureSource) => {
    setError("");
    setBusy(source);
    const res = await choosePicture(source);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    await done();
  };
  const upload = async () => {
    setError("");
    setBusy("upload");
    const res = await pickAndUploadPhoto();
    setBusy(null);
    if ("cancelled" in res) return;
    if (!res.ok) return setError(res.error);
    await done();
  };

  return (
    <Screen title="Your picture">
      <PopIn style={{ alignItems: "center", gap: 8 }}>
        <View style={st.current}><Avatar src={current} size={120} /></View>
        <Text style={st.hint}>Pick the picture players see on your card.</Text>
      </PopIn>
      <View style={st.grid}>
        {SOURCES.map(({ source, label, how }) => {
          const url = options[source];
          return (
            <Pressable key={source} onPress={url ? () => pick(source) : () => router.push("/settings")} style={({ pressed }) => [st.tile, !url && st.tileOff, pressed && { transform: [{ scale: 0.96 }] }]} accessibilityRole="button" accessibilityLabel={url ? `Use my ${label} picture` : how}>
              <View style={st.thumb}>
                {url ? <Image source={url} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : <BrandIcon name={source} size={34} tint={color.faint} />}
                {busy === source ? <View style={st.busy}><ActivityIndicator color="#fff" /></View> : null}
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <BrandIcon name={source} size={14} tint={url ? "#fff" : color.faint} />
                <Text style={[st.label, !url && { color: color.faint }]}>{label}</Text>
              </View>
              {url ? null : <Text style={st.how}>{how}</Text>}
            </Pressable>
          );
        })}
        <View style={[st.tile, st.tileOff]} accessibilityLabel="PlayStation, coming soon">
          <View style={st.thumb}><BrandIcon name="playstation" size={34} tint={color.faint} /></View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <BrandIcon name="playstation" size={14} tint={color.faint} />
            <Text style={[st.label, { color: color.faint }]}>PlayStation</Text>
          </View>
          <Text style={st.how}>Coming soon</Text>
        </View>
      </View>
      <Pressable onPress={upload} style={({ pressed }) => [st.upload, pressed && { transform: [{ scale: 0.97 }] }]} accessibilityRole="button">
        {busy === "upload" ? <ActivityIndicator color="#fff" /> : <ImagePlus size={22} color="#fff" />}
        <Text style={st.uploadText}>Upload from your phone</Text>
      </Pressable>
      <ErrorText text={error} />
    </Screen>
  );
}

const st = StyleSheet.create({
  current: { padding: 4, borderRadius: 70, borderWidth: 3, borderColor: color.gold },
  hint: { fontFamily: font.body, fontSize: 14, color: color.soft, textAlign: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { width: "47.5%", alignItems: "center", gap: 8, padding: 12, borderRadius: 18, backgroundColor: "#141d40", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  tileOff: { opacity: 0.7 },
  thumb: { width: 92, height: 92, borderRadius: 46, overflow: "hidden", backgroundColor: color.surface2, alignItems: "center", justifyContent: "center" },
  busy: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  label: { fontFamily: font.heading, fontSize: 15, color: "#fff" },
  how: { fontFamily: font.body, fontSize: 11.5, color: color.muted, textAlign: "center" },
  upload: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 54, borderRadius: 999, backgroundColor: "#141d40", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  uploadText: { fontFamily: font.heading, fontSize: 16, color: "#fff" },
});
