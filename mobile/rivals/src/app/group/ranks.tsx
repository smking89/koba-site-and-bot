// The leader's rank editor: names, badges (25 to pick from), what each rank is allowed to do, order, add and remove.
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Check, ChevronDown, ChevronUp, Trash2 } from "lucide-react-native";
import { Screen } from "@/components/Screen";
import { Button, ErrorText, Panel } from "@/components/ui";
import { RankBadge } from "@/components/GroupBits";
import { buzz } from "@/components/fx";
import { groupAction, loadGroup, PERMS, RANK_ICONS, type GroupKind, type GroupRank, type Perm } from "@/lib/clans";
import { color, font } from "@/theme";

type Draft = Pick<GroupRank, "name" | "icon" | "perms"> & { id?: string; key: string };

export default function Ranks() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ranks, setRanks] = useState<Draft[]>([]);
  const [kind, setKind] = useState<GroupKind>("clan");
  const [picking, setPicking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    loadGroup(id).then((r) => {
      if (!r.ok) return setError(r.error);
      setKind(r.group.kind);
      setRanks(r.group.ranks.map((x) => ({ id: x.id, key: x.id, name: x.name, icon: x.icon, perms: x.perms ?? [] })));
    });
  }, [id]);
  const change = (i: number, patch: Partial<Draft>) => setRanks((list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggle = (i: number, perm: Perm) => setRanks((list) => list.map((r, j) => (j === i ? { ...r, perms: r.perms.includes(perm) ? r.perms.filter((p) => p !== perm) : [...r.perms, perm] } : r)));
  const perms = PERMS.filter((p) => kind === "clan" || !p.clanOnly);
  const move = (i: number, by: number) => setRanks((list) => {
    const j = i + by;
    if (j < 1 || j >= list.length || i === 0) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
  const save = async () => {
    setBusy(true); setError("");
    const r = await groupAction(id, "ranks", { ranks: ranks.map(({ id: rid, name, icon, perms: p }) => ({ id: rid, name, icon, perms: p })) });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    buzz.win();
    router.back();
  };
  return (
    <Screen title="Ranks and permissions">
      <Text style={st.help}>Top rank is the leader&apos;s and can do everything. Tap what each rank is allowed to do. Promoting, demoting and removing only work on members below their own rank.</Text>
      {ranks.map((r, i) => (
        <Panel key={r.key} style={{ padding: 12, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Pressable onPress={() => setPicking(i)} accessibilityLabel={`Pick a badge for ${r.name}`} style={st.badgeBtn}>
              <RankBadge icon={r.icon} size={44} />
            </Pressable>
            <TextInput value={r.name} onChangeText={(t) => change(i, { name: t.slice(0, 20) })} placeholder="Rank name" placeholderTextColor={color.faint} style={st.input} />
            {i > 0 ? (
              <View style={{ gap: 2 }}>
                <Pressable onPress={() => move(i, -1)} disabled={i === 1} hitSlop={6} accessibilityLabel="Move up"><ChevronUp size={20} color={i === 1 ? color.faint : "#fff"} /></Pressable>
                <Pressable onPress={() => move(i, 1)} disabled={i === ranks.length - 1} hitSlop={6} accessibilityLabel="Move down"><ChevronDown size={20} color={i === ranks.length - 1 ? color.faint : "#fff"} /></Pressable>
              </View>
            ) : null}
          </View>
          {i === 0 ? (
            <Text style={st.small}>Leader · can do everything</Text>
          ) : (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text style={[st.permHead, { flex: 1 }]}>CAN</Text>
                {ranks.length > 2 ? <Pressable onPress={() => setRanks((list) => list.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel={`Remove ${r.name}`}><Trash2 size={20} color="#ff8f86" /></Pressable> : null}
              </View>
              <View style={st.perms}>
                {perms.map((p) => {
                  const on = r.perms.includes(p.key);
                  return (
                    <Pressable key={p.key} onPress={() => toggle(i, p.key)} style={[st.perm, on && st.permOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${r.name}: ${p.label}`}>
                      {on ? <Check size={14} color="#06210f" strokeWidth={3} /> : null}
                      <Text style={[st.permText, on && { color: "#06210f" }]}>{p.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {!r.perms.length ? <Text style={st.faint}>Nothing extra: plays with the {kind} only.</Text> : null}
            </View>
          )}
        </Panel>
      ))}
      {ranks.length < 10 ? <Button label="Add a rank" kind="ghost" onPress={() => setRanks((list) => [...list, { key: `new-${Date.now()}`, name: "New rank", icon: 1, perms: [] }])} /> : null}
      <ErrorText text={error} />
      <Button label="Save ranks" kind="red" busy={busy} disabled={ranks.some((r) => !r.name.trim())} onPress={save} />
      <Modal visible={picking !== null} transparent animationType="fade" onRequestClose={() => setPicking(null)}>
        <Pressable style={st.backdrop} onPress={() => setPicking(null)}>
          <Pressable style={st.picker} onPress={() => undefined}>
            <Text style={st.pickerTitle}>Pick a badge</Text>
            <ScrollView contentContainerStyle={st.grid}>
              {RANK_ICONS.map((_, n) => (
                <Pressable key={n} onPress={() => { if (picking !== null) change(picking, { icon: n + 1 }); setPicking(null); }} style={[st.cell, picking !== null && ranks[picking]?.icon === n + 1 && st.cellOn]} accessibilityLabel={`Badge ${n + 1}`}>
                  <RankBadge icon={n + 1} size={46} />
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const st = StyleSheet.create({
  help: { fontFamily: font.body, fontSize: 13.5, lineHeight: 19, color: color.muted },
  badgeBtn: { width: 56, height: 56, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(4,8,30,0.4)" },
  input: { flex: 1, height: 46, borderRadius: 12, paddingHorizontal: 12, backgroundColor: "#0d1433", borderWidth: 1.5, borderColor: color.border, color: "#fff", fontFamily: font.heading, fontSize: 16 },
  small: { fontFamily: font.medium, fontSize: 13, color: color.soft },
  faint: { fontFamily: font.body, fontSize: 12, color: color.muted },
  permHead: { fontFamily: font.bold, fontSize: 12, letterSpacing: 1, color: color.muted },
  perms: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  perm: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 11, height: 32, borderRadius: 999, backgroundColor: "#0d1433", borderWidth: 1, borderColor: color.border },
  permOn: { backgroundColor: color.green, borderColor: color.green },
  permText: { fontFamily: font.bold, fontSize: 12.5, color: color.soft },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 20 },
  picker: { maxHeight: "80%", borderRadius: 22, padding: 16, backgroundColor: "#0d1433", borderWidth: 1, borderColor: color.border },
  pickerTitle: { fontFamily: font.heading, fontSize: 18, color: "#fff", textAlign: "center", marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  cell: { width: 60, height: 60, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.04)" },
  cellOn: { borderWidth: 2, borderColor: color.gold },
});
