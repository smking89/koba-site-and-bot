import { Redirect, Tabs } from "expo-router";
import { Gamepad2, Send, User, Users } from "lucide-react-native";
import { useAuth } from "@/lib/auth";
import { color, font } from "@/theme";

export default function TabLayout() {
  const { state } = useAuth();
  if (state.status !== "signedIn") return <Redirect href="/" />;
  // Active tabs are solid, inactive ones a grey outline.
  const icon = (Icon: typeof Users) => function TabIcon({ focused }: { focused: boolean }) {
    const tint = focused ? "#fff" : color.faint;
    return <Icon size={26} color={tint} fill={focused ? tint : "transparent"} strokeWidth={focused ? 1.6 : 2} />;
  };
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
      <Tabs.Screen name="friends" options={{ title: "Friends", tabBarIcon: icon(Users) }} />
      <Tabs.Screen name="index" options={{ title: "Matchmaking", tabBarIcon: ({ focused }) => <Gamepad2 size={26} color={focused ? color.red : color.faint} fill={focused ? color.red : "transparent"} strokeWidth={focused ? 1.6 : 2} /> }} />
      <Tabs.Screen name="chats" options={{ title: "Chats", tabBarIcon: icon(Send) }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: icon(User) }} />
    </Tabs>
  );
}
