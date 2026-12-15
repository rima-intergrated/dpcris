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
        <Text style={{ fontFamily: "Inter_700Bold", color: COLORS.ink, fontWeight: "700" }}>Opening DPCRIS Consumerâ€¦</Text>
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
      <StatusBar style="dark" />
      <View style={{ backgroundColor: COLORS.white, borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingHorizontal: 16, paddingTop: 44, paddingBottom: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={{ fontFamily: "Inter_800ExtraBold", color: COLORS.ink, fontWeight: "800", fontSize: 16 }}>DPCRIS Consumer</Text>
            <Text style={{ fontFamily: "Inter_400Regular", color: COLORS.textSecondary, fontSize: 12 }}>Karibu, {user.fullName.split(" ")[0]} Â· {user.email}</Text>
          </View>
          <Pressable onPress={async () => { await clearSession(); setUser(null); }} hitSlop={8}>
            <Text style={{ fontFamily: "Inter_700Bold", color: COLORS.primaryDark, fontSize: 12, fontWeight: "700" }}>Sign out</Text>
          </Pressable>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {tab === "track" && <TrackScreen user={user} onAskChat={goChat} onLodgeComplaint={goComplaint} />}
        {tab === "chat" && <ChatScreen initialTrackingId={chatTrackingId} />}
        {tab === "complaints" && <ComplaintScreen user={user} initialTrackingId={complaintTrackingId} />}
      </View>

      <View style={{ flexDirection: "row", backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#E3E3E3" }}>
        {TABS.map((tabItem) => {
          const active = tab === tabItem.key;
          return (
            <Pressable key={tabItem.key} onPress={() => setTab(tabItem.key)} style={{ flex: 1, paddingVertical: 12, alignItems: "center" }}>
              <Text style={{ fontFamily: "Inter_600SemiBold", fontWeight: active ? "800" : "600", color: active ? COLORS.primaryDark : COLORS.textSecondary, fontSize: 13 }}>
                {tabItem.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

