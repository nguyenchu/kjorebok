import { useEffect } from "react";
import { Stack, router, useSegments } from "expo-router";
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { StatusBar } from "expo-status-bar";
import { AuthProvider, useAuth } from "@/lib/auth";
import {
  ensureTrackingConfigured,
  refreshCarShortcutVehicles,
  BACKGROUND_LOCATION_TASK,
} from "@/lib/tripTracker";

function NavigationGuard() {
  const { user, loading } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    if (loading) return;
    const inAuthGroup = segments[0] === "login";
    if (!user && !inAuthGroup) {
      router.replace("/login");
    } else if (user && inAuthGroup) {
      router.replace("/(tabs)");
    }
  }, [user, loading, segments]);

  return null;
}

function TrackingBootstrap() {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading || !user) return;

    // Independent of tracking setup, and best-effort: Shortcuts keeps the
    // last list it was given.
    refreshCarShortcutVehicles().catch(() => {});

    const handle = setTimeout(async () => {
      const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(() => false);
      if (alreadyRunning) {
        ensureTrackingConfigured().catch(() => {});
        return;
      }

      const shown = await AsyncStorage.getItem("tracking_rationale_shown").catch(() => null);
      if (shown) {
        ensureTrackingConfigured().catch(() => {});
        return;
      }

      const requestAccess = () => {
        AsyncStorage.setItem("tracking_rationale_shown", "1").catch(() => {});
        ensureTrackingConfigured().catch(() => {});
      };

      Alert.alert(
        "Automatisk turregistrering",
        "Kjørebok bruker GPS til å oppdage når du starter og avslutter en kjøretur — helt automatisk, uten at du trenger å gjøre noe.\n\nLokasjonen din brukes til å registrere turer og finne adresser og stedsnavn, aldri til reklame.",
        // Apple wants a single, neutral button that leads to the system prompt,
        // where the user can decline. Google wants a way to decline here.
        Platform.OS === "ios"
          ? [{ text: "Fortsett", onPress: requestAccess }]
          : [
              { text: "Gi tillatelse", onPress: requestAccess },
              {
                text: "Ikke nå",
                style: "cancel",
                onPress: () => AsyncStorage.setItem("tracking_rationale_shown", "1").catch(() => {}),
              },
            ]
      );
    }, 1200);

    return () => clearTimeout(handle);
  }, [user, loading]);

  return null;
}

function BootScreen() {
  return (
    <View style={styles.bootScreen}>
      <Text style={styles.bootLogo}>🚗</Text>
      <Text style={styles.bootTitle}>Kjørebok</Text>
      <ActivityIndicator size="small" color="#2563eb" style={styles.bootSpinner} />
    </View>
  );
}

function RootNavigator() {
  const { loading } = useAuth();

  if (loading) {
    return <BootScreen />;
  }

  return (
    <>
      <StatusBar style="dark" backgroundColor="#eef6ff" />
      <NavigationGuard />
      <TrackingBootstrap />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="login" />
        <Stack.Screen
          name="trip/[id]"
          options={{
            // Set here rather than from the screen, so the header and its
            // back button exist from the moment the screen is pushed.
            headerShown: true,
            title: "Tur",
            headerBackTitle: "Tilbake",
            headerStyle: { backgroundColor: "#eef6ff" },
            headerShadowVisible: false,
            headerTintColor: "#0f172a",
            headerTitleStyle: { fontWeight: "700", fontSize: 18, color: "#0f172a" },
          }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    // Required for the swipe gestures on the trip list; without it the
    // handlers never receive touches.
    <GestureHandlerRootView style={styles.root}>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bootScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#f8fafc",
  },
  bootLogo: {
    fontSize: 56,
    marginBottom: 12,
  },
  bootTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: "#0f172a",
  },
  bootSpinner: {
    marginTop: 24,
  },
});
