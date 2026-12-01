// Pick a GIF for chat: trending to start, search as you type. GIFs come from KLIPY through koba.games.
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { Search, X } from "lucide-react-native";
import { api } from "@/lib/api";
import type { Gif } from "@/lib/types";
import { color, font } from "@/theme";

export function GifPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (gif: Gif) => void }) {
  const { width, height } = useWindowDimensions();
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<Gif[] | null>(null);
  const [error, setError] = useState("");
  // Search a moment after typing stops, so each letter isn't a request.
  useEffect(() => {
    if (!open) return;
    let live = true;
    const timer = setTimeout(async () => {
      setError("");
      const res = await api<{ gifs: Gif[] }>(`/api/rivals/gifs${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`);
      if (!live) return;
      if (res.ok) setGifs(res.gifs);
      else { setGifs([]); setError(res.error); }
    }, query ? 400 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [open, query]);
  const tile = (width - 16 * 2 - 8) / 2;
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel="Close GIFs" />
      <View style={[st.sheet, { height: height * 0.68 }]}>
        <View style={st.head}>
          <View style={st.search}>
            <Search size={18} color={color.muted} />
            <TextInput value={query} onChangeText={setQuery} placeholder="Search KLIPY" placeholderTextColor={color.faint} autoCorrect={false} style={st.input} accessibilityLabel="Search GIFs" />
          </View>
          <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close GIFs" style={{ padding: 6 }}><X size={22} color="#fff" /></Pressable>
        </View>
        {gifs === null ? (
          <ActivityIndicator color="#fff" style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={gifs}
            keyExtractor={(g) => g.id}
            numColumns={2}
            columnWrapperStyle={{ gap: 8 }}
            contentContainerStyle={{ gap: 8, padding: 16, paddingTop: 4 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={st.empty}>{error || "No GIFs found. Try another word."}</Text>}
            renderItem={({ item }) => (
              <Pressable onPress={() => onPick(item)} accessibilityLabel={item.title || "GIF"} style={({ pressed }) => [{ width: tile, height: Math.min(tile * 1.4, Math.max(tile * 0.6, (tile * item.preview.height) / item.preview.width)), borderRadius: 12, overflow: "hidden", backgroundColor: color.surface2 }, pressed && { opacity: 0.7 }]}>
                <Image source={item.preview.url} style={StyleSheet.absoluteFill} contentFit="cover" autoplay />
              </Pressable>
            )}
          />
        )}
        <Text style={st.powered}>Powered by KLIPY</Text>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { backgroundColor: "#0d1433", borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: color.border, paddingBottom: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 8, padding: 14 },
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: color.surface2 },
  input: { flex: 1, color: "#fff", fontFamily: font.body, fontSize: 16 },
  empty: { textAlign: "center", color: color.muted, fontFamily: font.body, marginTop: 40 },
  powered: { textAlign: "center", fontFamily: font.bold, fontSize: 11, letterSpacing: 0.5, color: color.faint, paddingTop: 4 },
});
