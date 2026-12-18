import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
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
import { clearSession, getStoredUser, getToken } from "./src/services/api";
import LoginScreen from "./src/screens/LoginScreen";
import TrackScreen from "./src/screens/TrackScreen";
import ChatScreen from "./src/screens/ChatScreen";
import ComplaintScreen from "./src/screens/ComplaintScreen";
import { COLORS } from "./src/components/ui";

const TABS = [
  { key: "track", label: "Track" },
  { key: "chat", label: "Assistant" },
  { key: "complaints", label: "Complaints" },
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
  const [user, setUser] = useState(undefined); // undefined = loading
  const [tab, setTab] = useState("track");
  const [chatTrackingId, setChatTrackingId] = useState("");
  const [complaintTrackingId, setComplaintTrackingId] = useState("");

  const restore = useCallback(async () => {
    const token = await getToken();
    const stored = await getStoredUser();
    setUser(token && stored ? stored : null);
  }, []);

  useEffect(() => {
    restore();
  }, [restore]);

  const goChat = (trackingId) => {
    if (trackingId) setChatTrackingId(trackingId);
    setTab("chat");
  };
  const goComplaint = (trackingId) => {
    if (trackingId) setComplaintTrackingId(trackingId);
    setTab("complaints");
  };

  if (!fontsLoaded && !fontError) {
    return <View style={{ flex: 1, backgroundColor: COLORS.background }} />;
  }

  if (user === undefined) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.background }}>
        <Text style={{ fontFamily: "Inter_700Bold", color: COLORS.ink, fontWeight: "700" }}>Opening DPCRIS Consumer...</Text>
        <StatusBar style="dark" />
      </View>
    );
  }

  if (!user) {
    return (
      <>
        <LoginScreen onLoggedIn={setUser} />
        <StatusBar style="dark" />
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <StatusBar style="light" />
      <View style={{ backgroundColor: COLORS.charcoal, borderBottomWidth: 3, borderBottomColor: COLORS.primary, paddingHorizontal: 16, paddingTop: 44, paddingBottom: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: "Inter_800ExtraBold", color: COLORS.white, fontWeight: "800", fontSize: 17 }} numberOfLines={1}>DPCRIS Consumer</Text>
            <Text style={{ fontFamily: "Inter_400Regular", color: COLORS.gray200, fontSize: 13 }} numberOfLines={1}>Karibu, {user.fullName.split(" ")[0]} · {user.email}</Text>
          </View>
          <Pressable
            onPress={async () => { await clearSession(); setUser(null); }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}
          >
            <Text style={{ fontFamily: "Inter_700Bold", color: COLORS.white, fontSize: 13, fontWeight: "700" }}>Sign out</Text>
          </Pressable>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {tab === "track" && <TrackScreen user={user} onAskChat={goChat} onLodgeComplaint={goComplaint} />}
        {tab === "chat" && <ChatScreen initialTrackingId={chatTrackingId} />}
        {tab === "complaints" && <ComplaintScreen user={user} initialTrackingId={complaintTrackingId} />}
      </View>

      <View style={{ flexDirection: "row", backgroundColor: COLORS.charcoal, borderTopWidth: 1.5, borderTopColor: COLORS.charcoal, paddingBottom: 16 }}>
        {TABS.map((tabItem) => {
          const active = tab === tabItem.key;
          return (
            <Pressable
              key={tabItem.key}
              onPress={() => setTab(tabItem.key)}
              accessibilityRole="tab"
              accessibilityLabel={tabItem.label}
              accessibilityState={{ selected: active }}
              android_ripple={{ color: "rgba(255,255,255,0.15)" }}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 56,
                paddingTop: 10,
                paddingBottom: 4,
                alignItems: "center",
                justifyContent: "flex-start",
                opacity: pressed ? 0.75 : 1,
                backgroundColor: active ? "rgba(255,255,255,0.10)" : "transparent",
              })}
            >
              <View style={{ position: "absolute", top: 0, left: "18%", right: "18%", height: 3, borderRadius: 2, backgroundColor: active ? COLORS.primary : "transparent" }} />
              <Text style={{ fontFamily: active ? "Inter_700Bold" : "Inter_600SemiBold", fontWeight: active ? "800" : "600", color: active ? COLORS.white : COLORS.gray300, fontSize: 14 }}>
                {tabItem.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

