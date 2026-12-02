// One conversation with a match.
import { play } from "@/lib/sound";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { ChevronLeft, EllipsisVertical, Send } from "lucide-react-native";
import { api } from "@/lib/api";
import type { Gif, Message } from "@/lib/types";
import { GifPicker } from "@/components/GifPicker";
import { reportPlayer, setBlock, setFollow } from "@/lib/clans";
import { color, font } from "@/theme";

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function Chat() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [gifOpen, setGifOpen] = useState(false);
  const list = useRef<FlatList<Message>>(null);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => list.current?.scrollToEnd({ animated: true }));
    return () => show.remove();
  }, []);

  const load = useCallback(async () => {
    const res = await api<{ messages: Message[] }>(`/api/rivals/matches/${id}/messages`);
    if (res.ok) {
      // A new message from them since the last look: a soft pop.
      setMessages((old) => {
        const theirs = (list: Message[]) => list.filter((m) => !m.mine).length;
        if (old.length && theirs(res.messages) > theirs(old)) play("message");
        return res.messages;
      });
    } else setError(res.error);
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

  const sendGif = async (gif: Gif) => {
    setGifOpen(false);
    const res = await api<{ message: Message }>(`/api/rivals/matches/${id}/messages`, { text: "", gif: { id: gif.id, ...gif.full } });
    if (res.ok) setMessages((m) => [...m, res.message]);
    else setError(res.error);
  };

  // The other player's id comes with the chat list; it's needed to follow, block or report them.
  const { player: otherId } = useLocalSearchParams<{ player?: string }>();
  const more = () => Alert.alert(name ?? "Player", undefined, [
    ...(otherId ? [{ text: "Follow", onPress: async () => { const r = await setFollow("player", otherId, true); setError(r.ok ? "" : r.error); } }] : []),
    { text: "Unmatch", style: "destructive" as const, onPress: async () => { await api(`/api/rivals/matches/${id}/unmatch`, {}); router.back(); } },
    ...(otherId
      ? [
          { text: "Block", style: "destructive" as const, onPress: async () => { await setBlock(otherId, true); router.back(); } },
          { text: "Report", style: "destructive" as const, onPress: () => Alert.alert(`Report ${name ?? "this player"}?`, "KOBA staff will look at it, and they'll be blocked.", [
            { text: "Cancel", style: "cancel" },
            ...["Harassment or hate", "Cheating", "Scam or spam", "Fake profile", "Underage", "Other"].map((reason) => ({ text: reason, onPress: async () => { await reportPlayer(otherId, reason); router.back(); } })),
          ]) },
        ]
      : []),
    { text: "Cancel", style: "cancel" as const },
  ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top", "bottom"]}>
      <View style={{ height: 54, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: color.border }}>
        <Pressable onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back" style={{ padding: 6 }}><ChevronLeft size={28} color="#fff" /></Pressable>
        <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 17, color: "#fff" }}>{name ?? "Chat"}</Text>
        <Pressable onPress={more} hitSlop={8} accessibilityLabel="More" style={{ padding: 6 }}><EllipsisVertical size={22} color="#fff" /></Pressable>
      </View>
      {/* Android draws edge to edge, so the system no longer shrinks the screen for the keyboard: pad on both. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 8}>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 8 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={{ textAlign: "center", color: color.muted, fontFamily: font.body, marginTop: 40 }}>You matched. Say hi and plan your next run.</Text>}
          renderItem={({ item }) =>
            item.gif && !item.text ? (
              // A GIF on its own: just the picture, rounded, with the time under it (no coloured bubble around it).
              <View style={{ alignSelf: item.mine ? "flex-end" : "flex-start", alignItems: item.mine ? "flex-end" : "flex-start", gap: 3 }}>
                <Image source={item.gif.url} accessibilityLabel="GIF" autoplay contentFit="cover"
                  style={{ width: 220, height: Math.min(300, Math.max(90, (220 * item.gif.height) / item.gif.width)), borderRadius: 18 }} />
                <Text style={{ color: color.muted, fontFamily: font.body, fontSize: 11, paddingHorizontal: 4 }}>{clock(item.at)}</Text>
              </View>
            ) : (
              <View style={{ alignSelf: item.mine ? "flex-end" : "flex-start", maxWidth: "80%", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, backgroundColor: item.mine ? color.red : color.surface2 }}>
                {item.gif ? (
                  <Image source={item.gif.url} accessibilityLabel="GIF" autoplay contentFit="cover"
                    style={{ width: 220, height: Math.min(300, Math.max(90, (220 * item.gif.height) / item.gif.width)), borderRadius: 12, marginBottom: 6 }} />
                ) : null}
                {item.text ? <Text style={{ color: "#fff", fontFamily: font.body, fontSize: 15, lineHeight: 21 }}>{item.text}</Text> : null}
                <Text style={{ color: "rgba(255,255,255,0.6)", fontFamily: font.body, fontSize: 11, marginTop: 2, alignSelf: "flex-end" }}>{clock(item.at)}</Text>
              </View>
            )
          }
        />
        {error ? <Text style={{ color: "#f87171", paddingHorizontal: 16, fontFamily: font.body }}>{error}</Text> : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: color.border }}>
          <Pressable onPress={() => setGifOpen(true)} accessibilityLabel="Send a GIF" style={{ height: 44, paddingHorizontal: 12, borderRadius: 22, backgroundColor: color.surface2, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: color.gold, fontFamily: font.heading, fontSize: 14, letterSpacing: 0.5 }}>GIF</Text>
          </Pressable>
          <TextInput value={text} onChangeText={setText} placeholder="Message" placeholderTextColor={color.faint} maxLength={1000} onSubmitEditing={send}
            style={{ flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: color.surface2, color: "#fff", fontFamily: font.body, fontSize: 16 }} />
          <Pressable onPress={send} accessibilityLabel="Send" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.red, alignItems: "center", justifyContent: "center" }}>
            <Send size={20} color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <GifPicker open={gifOpen} onClose={() => setGifOpen(false)} onPick={sendGif} />
    </SafeAreaView>
  );
}
