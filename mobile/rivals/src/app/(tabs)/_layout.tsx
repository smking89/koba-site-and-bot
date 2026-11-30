import { Redirect, Tabs } from "expo-router";
import { NavIcon, type NavIconName } from "@/components/NavIcon";
import { useAuth } from "@/lib/auth";
import { color, font } from "@/theme";

const tabIcon = (name: NavIconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <NavIcon name={name} active={focused} />;
  };

export default function TabLayout() {
  const { state } = useAuth();
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#fff",
        tabBarInactiveTintColor: color.faint,
        tabBarStyle: { backgroundColor: color.bg, borderTopColor: color.border },
        tabBarLabelStyle: { fontFamily: font.medium, fontSize: 11, lineHeight: 15, paddingBottom: 2 },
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
