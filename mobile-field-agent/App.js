import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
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
import { initDb, countPending, clearIdBlocks } from "./src/db/database";
import { clearSession, getStoredAgent, getToken } from "./src/services/api";
import { ensureIdBlock, syncPending } from "./src/services/syncEngine";
import LoginScreen from "./src/screens/LoginScreen";
import CaptureScreen from "./src/screens/CaptureScreen";
import QueueScreen from "./src/screens/QueueScreen";
import ScanScreen from "./src/screens/ScanScreen";
import ParcelsScreen from "./src/screens/ParcelsScreen";
import ProfileScreen from "./src/screens/ProfileScreen";
import { COLORS } from "./src/components/ui";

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
  const [queueSignal, setQueueSignal] = useState(0);

  const refreshQueue = useCallback(async () => {
    try {
      setQueueCount(await countPending());
    } catch {
      setQueueCount(0);
    }
    setQueueSignal((n) => n + 1);
  }, []);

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
        await syncPending().catch(() => {});
        await refreshQueue();
      }
    });
    return unsub;
  }, [agent, refreshQueue]);

  if (!fontsLoaded && !fontError) {
    return <View style={{ flex: 1, backgroundColor: COLORS.background }} />;
  }

  if (agent === undefined) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.background }}>
        <Text style={{ fontFamily: "Inter_700Bold", color: COLORS.ink, fontWeight: "700" }}>Opening DPCRIS Field Agentâ€¦</Text>
        <StatusBar style="dark" />
      </View>
    );
  }

  if (!agent) {
    return (
      <>
        <LoginScreen onLoggedIn={(user) => { setAgent(user); refreshQueue(); }} />
        <StatusBar style="dark" />
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <StatusBar style="dark" />
      <View style={{ backgroundColor: COLORS.white, borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingHorizontal: 16, paddingTop: 44, paddingBottom: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={{ fontFamily: "Inter_800ExtraBold", color: COLORS.ink, fontWeight: "800", fontSize: 16 }}>DPCRIS Field Agent</Text>
            <Text style={{ fontFamily: "Inter_400Regular", color: COLORS.textSecondary, fontSize: 12 }}>{agent.fullName} Â· {agent.email}</Text>
          </View>
          <View style={{ alignItems: "flex-end", gap: 4 }}>
            <Text style={{ fontFamily: "Inter_700Bold", color: online ? COLORS.gray700 : COLORS.primaryDark, fontSize: 12, fontWeight: "700" }}>
              {online ? "â— Online" : "â— Offline â€” queueing"}
            </Text>
            <Pressable
              onPress={async () => { await clearIdBlocks().catch(() => {}); await clearSession(); setAgent(null); }}
              hitSlop={8}
            >
              <Text style={{ fontFamily: "Inter_700Bold", color: COLORS.primaryDark, fontSize: 12, fontWeight: "700" }}>Sign out</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {tab === "capture" && <CaptureScreen onQueued={refreshQueue} />}
        {tab === "scan" && <ScanScreen onQueued={refreshQueue} />}
        {tab === "queue" && <QueueScreen refreshSignal={queueSignal} />}
        {tab === "parcels" && <ParcelsScreen />}
        {tab === "profile" && <ProfileScreen />}
      </View>

      <View style={{ flexDirection: "row", backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#E3E3E3" }}>
        {TABS.map((tabItem) => {
          const active = tab === tabItem.key;
          return (
            <Pressable
              key={tabItem.key}
              onPress={() => setTab(tabItem.key)}
              style={{ flex: 1, paddingVertical: 12, alignItems: "center" }}
            >
              <Text style={{ fontFamily: "Inter_600SemiBold", fontWeight: active ? "800" : "600", color: active ? COLORS.primaryDark : COLORS.textSecondary, fontSize: 13 }}>
                {tabItem.label}
                {tabItem.key === "queue" && queueCount > 0 ? ` (${queueCount})` : ""}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

