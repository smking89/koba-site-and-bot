// One conversation with a match.
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { ChevronLeft, EllipsisVertical, Send } from "lucide-react-native";
import { api } from "@/lib/api";
import type { Message } from "@/lib/types";
import { color, font } from "@/theme";

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function Chat() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const list = useRef<FlatList<Message>>(null);

  const load = useCallback(async () => {
    const res = await api<{ messages: Message[] }>(`/api/rivals/matches/${id}/messages`);
    if (res.ok) setMessages(res.messages);
    else setError(res.error);
  }, [id]);
  useEffect(() => {
    const t = setInterval(load, 5000);
    const first = setTimeout(load, 0);
    return () => { clearInterval(t); clearTimeout(first); };
  }, [load]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setText("");
    const res = await api<{ message: Message }>(`/api/rivals/matches/${id}/messages`, { text: body });
    if (res.ok) setMessages((m) => [...m, res.message]);
    else { setError(res.error); setText(body); }
  };

  const more = () => Alert.alert(name ?? "Player", undefined, [
    { text: "Unmatch", style: "destructive", onPress: async () => { await api(`/api/rivals/matches/${id}/unmatch`, {}); router.back(); } },
    { text: "Cancel", style: "cancel" },
  ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top", "bottom"]}>
      <View style={{ height: 54, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: color.border }}>
        <Pressable onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back" style={{ padding: 6 }}><ChevronLeft size={28} color="#fff" /></Pressable>
        <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 17, color: "#fff" }}>{name ?? "Chat"}</Text>
        <Pressable onPress={more} hitSlop={8} accessibilityLabel="More" style={{ padding: 6 }}><EllipsisVertical size={22} color="#fff" /></Pressable>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 8 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={{ textAlign: "center", color: color.muted, fontFamily: font.body, marginTop: 40 }}>You matched. Say hi and plan your next run.</Text>}
          renderItem={({ item }) => (
            <View style={{ alignSelf: item.mine ? "flex-end" : "flex-start", maxWidth: "80%", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, backgroundColor: item.mine ? color.red : color.surface2 }}>
              <Text style={{ color: "#fff", fontFamily: font.body, fontSize: 15, lineHeight: 21 }}>{item.text}</Text>
              <Text style={{ color: "rgba(255,255,255,0.6)", fontFamily: font.body, fontSize: 11, marginTop: 2, alignSelf: "flex-end" }}>{clock(item.at)}</Text>
            </View>
          )}
        />
        {error ? <Text style={{ color: "#f87171", paddingHorizontal: 16, fontFamily: font.body }}>{error}</Text> : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: color.border }}>
          <TextInput value={text} onChangeText={setText} placeholder="Message" placeholderTextColor={color.faint} maxLength={1000} onSubmitEditing={send}
            style={{ flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: color.surface2, color: "#fff", fontFamily: font.body, fontSize: 16 }} />
          <Pressable onPress={send} accessibilityLabel="Send" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.red, alignItems: "center", justifyContent: "center" }}>
            <Send size={20} color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
