// Small pieces for clans and teams: the hexagon crest, rank badges, list rows and the 4-digit code field.
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { assetUrl } from "@/lib/api";
import { CLAN_ART, rankIcon, type GroupKind, type GroupSummary } from "@/lib/clans";
import { Button } from "./ui";
import { color, font } from "@/theme";

/** A clan's or team's picture in its hexagon frame (gold for clans, blue for teams); the tag when there's no picture. */
export function GroupCrest({ kind, avatar, tag, size = 72 }: { kind: GroupKind; avatar?: string; tag: string; size?: number }) {
  const h = Math.round(size * 1.12);
  return (
    <View style={{ width: size, height: h, alignItems: "center", justifyContent: "center" }} accessibilityLabel={`${tag} crest`}>
      <Image source={CLAN_ART.frameBg[kind]} style={StyleSheet.absoluteFill} contentFit="contain" />
      {avatar ? (
        <Image source={assetUrl(avatar)} style={{ width: size * 0.74, height: size * 0.74, borderRadius: size * 0.14 }} contentFit="cover" />
      ) : (
        <Text style={{ fontFamily: font.display, fontSize: size * (tag.length > 3 ? 0.26 : 0.34), color: "#fff", textShadowColor: "rgba(0,0,0,0.5)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 }}>{tag}</Text>
      )}
      <Image source={CLAN_ART.frame[kind]} style={StyleSheet.absoluteFill} contentFit="contain" pointerEvents="none" />
    </View>
  );
}

export function RankBadge({ icon, size = 28 }: { icon: number; size?: number }) {
  return <Image source={rankIcon(icon)} style={{ width: size, height: size }} contentFit="contain" />;
}

/** One clan or team in a list: crest, name and tag, region and size, combined KOBA Score, and an action. */
export function GroupRow({ group, onPress, right }: { group: GroupSummary; onPress?: () => void; right?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [st.row, pressed && { opacity: 0.8 }]} accessibilityRole={onPress ? "button" : undefined}>
      <GroupCrest kind={group.kind} avatar={group.avatar} tag={group.tag} size={46} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={st.name}>{group.name} <Text style={{ color: color.gold }}>[{group.tag}]</Text></Text>
        <Text numberOfLines={1} style={st.meta}>{group.region} · {group.size}/{group.cap} · <Text style={{ color: color.gold }}>★ {group.score.toLocaleString("en-US")}</Text></Text>
      </View>
      {right}
    </Pressable>
  );
}

/** The 4-digit code: four big boxes, numbers only. */
export function CodeField({ onSubmit, busy }: { onSubmit: (code: string) => void; busy?: boolean }) {
  const [code, setCode] = useState("");
  return (
    <View style={{ gap: 10 }}>
      <View>
        <View style={{ flexDirection: "row", gap: 10, justifyContent: "center" }} pointerEvents="none">
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[st.digit, code.length === i && { borderColor: color.gold }]}>
              <Text style={st.digitText}>{code[i] ?? ""}</Text>
            </View>
          ))}
        </View>
        <TextInput value={code} onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" maxLength={4}
          accessibilityLabel="4-digit code" style={StyleSheet.absoluteFill} caretHidden selectionColor="transparent" />
      </View>
      <Button label="Join" kind="green" busy={busy} disabled={code.length !== 4} onPress={() => onSubmit(code)} />
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12 },
  name: { fontFamily: font.heading, fontSize: 16, color: "#fff" },
  meta: { fontFamily: font.body, fontSize: 12.5, color: color.muted, marginTop: 2 },
  digit: { width: 54, height: 62, borderRadius: 14, borderWidth: 2, borderColor: color.border, backgroundColor: "#0d1433", alignItems: "center", justifyContent: "center" },
  digitText: { fontFamily: font.display, fontSize: 30, color: "#fff" },
});
