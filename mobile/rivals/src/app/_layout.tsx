import { useEffect } from "react";
import { initSound } from "@/lib/sound";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { LilitaOne_400Regular } from "@expo-google-fonts/lilita-one/400Regular";
import { ChakraPetch_700Bold } from "@expo-google-fonts/chakra-petch/700Bold";
import { Roboto_400Regular } from "@expo-google-fonts/roboto/400Regular";
import { Roboto_500Medium } from "@expo-google-fonts/roboto/500Medium";
import { Roboto_700Bold } from "@expo-google-fonts/roboto/700Bold";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AuthProvider } from "@/lib/auth";
import { color } from "@/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({ LilitaOne_400Regular, ChakraPetch_700Bold, Roboto_400Regular, Roboto_500Medium, Roboto_700Bold });
  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);
  useEffect(() => { initSound(); }, []);
  if (!loaded && !error) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.bg }}>
      <AuthProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg }, animation: "slide_from_right" }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="welcome" />
          <Stack.Screen name="login" />
          <Stack.Screen name="register" />
          <Stack.Screen name="setup" />
          <Stack.Screen name="reactivate" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="chat/[id]" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="username" />
          <Stack.Screen name="photo" />
          <Stack.Screen name="auth" />
          <Stack.Screen name="close-account" />
          <Stack.Screen name="checkin" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
          <Stack.Screen name="match" options={{ presentation: "transparentModal", animation: "fade" }} />
        </Stack>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}
