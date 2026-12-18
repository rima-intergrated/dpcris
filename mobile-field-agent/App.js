import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { StatusBar } from "expo-status-bar";
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  Inter_900Black,
} from "@expo-google-fonts/inter";
import { initDb, countPending, clearIdBlocks, clearFieldConfigCache } from "./src/db/database";
import { clearSession, getStoredAgent, getToken } from "./src/services/api";
import { ensureIdBlock, syncPending } from "./src/services/syncEngine";
import { pushPendingFieldConfig } from "./src/services/fieldConfig";
import LoginScreen from "./src/screens/LoginScreen";
import CaptureScreen from "./src/screens/CaptureScreen";
import QueueScreen from "./src/screens/QueueScreen";
import ScanScreen from "./src/screens/ScanScreen";
import ParcelsScreen from "./src/screens/ParcelsScreen";
import ProfileScreen from "./src/screens/ProfileScreen";
import { COLORS, FONTS } from "./src/components/ui";

const TABS = [
  { key: "capture", label: "Capture" },
  { key: "scan", label: "Scan" },
  { key: "queue", label: "Queue" },
  { key: "parcels", label: "Parcels" },
  { key: "profile", label: "Profile" },
];

export default function App() {
  // Inter across the entire app (see FONTS in src/components/ui.js).
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Inter_900Black,
  });
  const [agent, setAgent] = useState(undefined); // undefined = loading
  const [tab, setTab] = useState("capture");
  const [queueCount, setQueueCount] = useState(0);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [queueSignal, setQueueSignal] = useState(0);
  const syncingRef = useRef(false);

  const refreshQueue = useCallback(async () => {
    try {
      setQueueCount(await countPending());
    } catch {
      setQueueCount(0);
    }
    setQueueSignal((n) => n + 1);
  }, []);

  const runSync = useCallback(async () => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      await syncPending().catch(() => {});
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      await refreshQueue();
    }
  }, [refreshQueue]);

  useEffect(() => {
    (async () => {
      await initDb().catch(() => {});
      const token = await getToken();
      const stored = await getStoredAgent();
      setAgent(token && stored ? stored : null);
      await refreshQueue();
    })();
  }, [refreshQueue]);

  // Reserve/top-up the offline tracking-ID block whenever a session starts.
  useEffect(() => {
    if (agent) ensureIdBlock().catch(() => {});
  }, [agent]);

  // Auto-sync whenever connectivity returns (offline-first resilience).
  useEffect(() => {
    const unsub = NetInfo.addEventListener(async (state) => {
      const isOnline = Boolean(state.isConnected && state.isInternetReachable !== false);
      setOnline(isOnline);
      if (isOnline && agent) {
        await runSync();
        // Field-option edits made offline are pushed on reconnect.
        await pushPendingFieldConfig().catch(() => {});
      }
    });
    return unsub;
  }, [agent, runSync]);

  const handleSignOut = useCallback(async () => {
    await clearIdBlocks().catch(() => {});
    await clearFieldConfigCache().catch(() => {});
    await clearSession();
    setAgent(null);
    setTab("capture");
  }, []);

  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: COLORS.background }}>
        <ActivityIndicator color={COLORS.primaryDark} size="large" />
        <Text style={{ fontFamily: FONTS.semiBold, color: COLORS.textSecondary, fontSize: 14 }}>Opening DPCRIS Field Agent...</Text>
        <StatusBar style="dark" />
      </View>
    );
  }

  if (agent === undefined) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: COLORS.background }}>
        <ActivityIndicator color={COLORS.primaryDark} size="large" />
        <Text style={{ fontFamily: FONTS.bold, color: COLORS.ink, fontWeight: "700", fontSize: 15 }}>Opening DPCRIS Field Agent...</Text>
        <StatusBar style="dark" />
      </View>
    );
  }

  if (!agent) {
    return (
      <>
        <LoginScreen onLoggedIn={(user) => { setAgent(user); refreshQueue(); }} />
        <StatusBar style="light" />
      </>
    );
  }

  const statusLabel = syncing
    ? "SYNCING..."
    : online
      ? "ONLINE"
      : queueCount > 0
        ? `OFFLINE - ${queueCount} IN QUEUE`
        : "OFFLINE";
  // Connectivity at a glance: green = online, red = offline (queueing), amber = syncing.
  const statusBg = syncing ? "#92400E" : online ? "#137333" : COLORS.primaryDark;
  const statusTextColor = COLORS.white;

  // Screens stay mounted (hidden) so an in-progress capture/scan is never lost
  // when the agent taps another tab to check the queue mid-form.
  const screenStyle = (key) => ({
    flex: 1,
    display: tab === key ? "flex" : "none",
  });

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <StatusBar style="light" />
      <View style={{ backgroundColor: COLORS.charcoal, borderBottomWidth: 1.5, borderBottomColor: COLORS.gray600, paddingHorizontal: 16, paddingTop: 48, paddingBottom: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: FONTS.extraBold, color: COLORS.white, fontWeight: "800", fontSize: 17 }} numberOfLines={1}>
              DPCRIS Field Agent
            </Text>
            <Text style={{ fontFamily: FONTS.regular, color: COLORS.gray200, fontSize: 13 }} numberOfLines={1}>
              {agent.fullName} · {agent.email}
            </Text>
          </View>
          <View
            accessibilityLiveRegion="polite"
            accessibilityLabel={`Connection status: ${statusLabel.toLowerCase()}`}
            style={{ backgroundColor: statusBg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 6 }}
          >
            {syncing ? <ActivityIndicator size="small" color={COLORS.white} /> : null}
            <Text style={{ fontFamily: FONTS.bold, color: statusTextColor, fontSize: 12, fontWeight: "700", letterSpacing: 0.4 }}>
              {statusLabel}
            </Text>
          </View>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        <View style={screenStyle("capture")}>
          <CaptureScreen onQueued={refreshQueue} />
        </View>
        <View style={screenStyle("scan")}>
          <ScanScreen onQueued={refreshQueue} active={tab === "scan"} />
        </View>
        <View style={screenStyle("queue")}>
          <QueueScreen refreshSignal={queueSignal} />
        </View>
        <View style={screenStyle("parcels")}>
          <ParcelsScreen />
        </View>
        <View style={screenStyle("profile")}>
          <ProfileScreen onSignOut={handleSignOut} />
        </View>
      </View>

      <View
        accessibilityRole="tablist"
        style={{ flexDirection: "row", backgroundColor: COLORS.charcoal, borderRadius: 28, padding: 6, marginHorizontal: 16, marginBottom: 16, shadowColor: "#000000", shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}
      >
        {TABS.map((tabItem) => {
          const active = tab === tabItem.key;
          const isQueue = tabItem.key === "queue";
          return (
            <Pressable
              key={tabItem.key}
              onPress={() => setTab(tabItem.key)}
              accessibilityRole="tab"
              accessibilityLabel={isQueue && queueCount > 0 ? `Queue, ${queueCount} pending` : tabItem.label}
              accessibilityState={{ selected: active }}
              android_ripple={{ color: "rgba(255,255,255,0.15)" }}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 52,
                marginHorizontal: 4,
                borderRadius: 999,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.75 : 1,
                backgroundColor: active ? "rgba(255,255,255,0.12)" : "transparent",
              })}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Text style={{ fontFamily: active ? FONTS.bold : FONTS.semiBold, fontWeight: active ? "800" : "600", color: active ? COLORS.white : COLORS.gray300, fontSize: 14 }}>
                  {tabItem.label}
                </Text>
                {isQueue && queueCount > 0 ? (
                  <View
                    accessibilityLabel={`${queueCount} pending`}
                    style={{ minWidth: 22, height: 22, borderRadius: 999, backgroundColor: COLORS.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}
                  >
                    <Text style={{ fontFamily: FONTS.bold, color: COLORS.white, fontSize: 12, fontWeight: "700" }}>{queueCount}</Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
