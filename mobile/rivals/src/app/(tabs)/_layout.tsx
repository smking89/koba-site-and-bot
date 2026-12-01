import { useEffect, useRef } from "react";
import { Redirect, Tabs, router } from "expo-router";
import { loadStreak } from "@/lib/streak";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NavIcon, type NavIconName } from "@/components/NavIcon";
import { useAuth } from "@/lib/auth";
import { color, font } from "@/theme";

const tabIcon = (name: NavIconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <NavIcon name={name} active={focused} />;
  };

export default function TabLayout() {
  const { state } = useAuth();
  // Room for the phone's own navigation bar (Android buttons, iPhone home bar) below the tabs.
  const insets = useSafeAreaInsets();
  // Once per app open: if today's check-in hasn't been claimed, show it.
  const asked = useRef(false);
  const signedIn = state.status === "signedIn";
  useEffect(() => {
    if (!signedIn || asked.current) return;
    asked.current = true;
    loadStreak().then((res) => {
      if (res.ok && !res.checkedInToday) router.push("/checkin");
    });
  }, [signedIn]);
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#fff",
        tabBarInactiveTintColor: color.faint,
        tabBarStyle: { backgroundColor: "#0a0f26", borderTopColor: color.border, borderTopWidth: 1, height: 62 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 4 },
        tabBarLabelStyle: { fontFamily: font.heading, fontSize: 11, lineHeight: 15, paddingBottom: 2 },
        sceneStyle: { backgroundColor: color.bg },
      }}
    >
      <Tabs.Screen name="friends" options={{ title: "Friends", tabBarIcon: tabIcon("friends") }} />
      <Tabs.Screen name="index" options={{ title: "Matchmaking", tabBarIcon: tabIcon("match") }} />
      <Tabs.Screen name="chats" options={{ title: "Chats", tabBarIcon: tabIcon("chats") }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: tabIcon("profile") }} />
    </Tabs>
  );
}
