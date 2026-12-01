import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { color, font } from "@/theme";
import { Backdrop } from "./fx";

/** A full screen with a back arrow and a title, for forms and settings. */
export function Screen({ title, children, back = true }: { title?: string; children: ReactNode; back?: boolean }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={["top", "bottom"]}>
      <Backdrop />
      <View style={{ height: 52, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
        {back ? (
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={{ position: "absolute", left: 10, padding: 6 }} accessibilityLabel="Back" hitSlop={8}>
            <ChevronLeft size={28} color="#fff" />
          </Pressable>
        ) : null}
        {title ? <Text style={{ fontFamily: font.bold, fontSize: 17, color: "#fff" }}>{title}</Text> : null}
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
