import { useEffect, useRef } from "react";
import { View } from "react-native";
import { Redirect, Tabs, router } from "expo-router";
import { Backdrop } from "@/components/fx";
import { loadStreak } from "@/lib/streak";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BAR, NavIcon, type NavIconName } from "@/components/NavIcon";
import { useAuth } from "@/lib/auth";
import { color, font } from "@/theme";

/** Icon size, how far it's lifted, and where the bar's top line crosses it (pixels from the icon's top). */
const ICON = 56;
const ICON_RAISE = -26;
const ICON_EDGE = 25;

/** Each tab is its icon's own shape, all the same size: gold, or red and lifted a little for the tab you're on. */
const tabIcon = (name: NavIconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return (
      <View style={{ marginTop: ICON_RAISE, transform: [{ translateY: focused ? -3 : 0 }] }}>
        <NavIcon name={name} active={focused} size={ICON} edge={ICON_EDGE + (focused ? 3 : 0)} />
      </View>
    );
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
    <View style={{ flex: 1, backgroundColor: color.bg }}>
    <Backdrop />
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.red,
        tabBarInactiveTintColor: color.gold,
        tabBarStyle: { backgroundColor: BAR.fill, borderTopColor: BAR.line, borderTopWidth: 1, height: 62 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 4 },
        tabBarLabelStyle: { fontFamily: font.heading, fontSize: 11, lineHeight: 15, paddingBottom: 2 },
        sceneStyle: { backgroundColor: "transparent" },
      }}
    >
      <Tabs.Screen name="friends" options={{ title: "Friends", tabBarIcon: tabIcon("friends") }} />
      <Tabs.Screen name="index" options={{ title: "Match", tabBarIcon: tabIcon("match") }} />
      <Tabs.Screen name="chats" options={{ title: "Chats", tabBarIcon: tabIcon("chats") }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: tabIcon("profile") }} />
    </Tabs>
    </View>
  );
}

