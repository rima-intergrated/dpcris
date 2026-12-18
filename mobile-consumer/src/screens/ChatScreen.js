import React, { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { api, getTrackingToken, setTrackingToken } from "../services/api";
import { COLORS, styles } from "../components/ui";

const QUICK_EN = ["Where is my parcel?", "Has it arrived?", "Has it been delayed?"];
const QUICK_NY = ["Phukusi langa lili kuti?", "Kodi phukusi langa lafika?", "Kodi lachedwa?"];

/**
 * Identity-verified tracking chatbot (English / Chichewa).
 * Guided fields (tracking ID, phone, OTP) ride along with every message;
 * the server reveals parcel details only after OTP verification or with a
 * valid tracking token from a previous verified session.
 */
export default function ChatScreen({ initialTrackingId }) {
  const [messages, setMessages] = useState([
    { id: "welcome", role: "bot", text: "Moni! Hello! I'm the DPCRIS tracking assistant.\nNdingakuthandizeni kutsatira phukusi lanu / I can track your parcel — share your tracking ID (MW-…)." },
  ]);
  const [input, setInput] = useState("");
  const [trackingId, setTrackingId] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [language, setLanguage] = useState("en"); // en | ny
  const [trackingToken, setTokenState] = useState(null);
  const [devOtp, setDevOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    if (initialTrackingId) setTrackingId(initialTrackingId);
    (async () => {
      const stored = await getTrackingToken();
      if (stored) setTokenState(stored);
    })();
  }, [initialTrackingId]);

  const push = (role, text) => {
    setMessages((currentMessages) => [...currentMessages, { id: `${Date.now()}-${Math.random()}`, role, text }]);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
  };

  const send = async (rawText) => {
    const text = (rawText ?? input).trim();
    if (!text || busy) return;
    push("user", text);
    setInput("");
    setBusy(true);
    try {
      const data = await api.post("/chatbot/message", {
        message: text,
        trackingId: trackingId || undefined,
        phone: phone || undefined,
        otpCode: otp.length === 6 ? otp : undefined,
        trackingToken: trackingToken || undefined,
        language,
      });
      push("bot", data.reply);
      if (data.session?.trackingId) setTrackingId(data.session.trackingId);
      if (data.language) setLanguage(data.language);
      if (data.devOtp) setDevOtp(data.devOtp);
      if (data.trackingToken) {
        setTokenState(data.trackingToken);
        await setTrackingToken(data.trackingToken);
        setOtp("");
        setDevOtp("");
      }
    } catch (err) {
      push("bot", err.message || "Sorry — something went wrong. Please try again. / Pepani, chinawonongeka. Yesaninso.");
    } finally {
      setBusy(false);
    }
  };

  const quick = language === "ny" ? QUICK_NY : QUICK_EN;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: COLORS.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ padding: 16, paddingBottom: 8 }}>
        <Text style={styles.title}>Tracking assistant</Text>
        <Text style={styles.subtitle}>English · Chichewa — verification required before parcel details are shared.</Text>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <Pressable onPress={() => setLanguage("en")} style={[styles.chip, language === "en" ? styles.chipActive : null]}>
            <Text style={[styles.chipText, language === "en" ? styles.chipTextActive : null]}>English</Text>
          </Pressable>
          <Pressable onPress={() => setLanguage("ny")} style={[styles.chip, language === "ny" ? styles.chipActive : null]}>
            <Text style={[styles.chipText, language === "ny" ? styles.chipTextActive : null]}>Chichewa</Text>
          </Pressable>
          {trackingToken ? (
            <View style={[styles.badge, { alignSelf: "center" }]}>
              <Text style={styles.badgeText}>✓ Verified session</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={{ paddingHorizontal: 16, gap: 8 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1.4 }}>
            <TextInput
              style={styles.input}
              value={trackingId}
              onChangeText={setTrackingId}
              placeholder="Tracking ID MW-…"
              autoCapitalize="characters"
              autoCorrect={false}
              accessibilityLabel="Tracking ID"
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="Phone +265…"
              keyboardType="phone-pad"
              accessibilityLabel="Phone on the parcel"
            />
          </View>
        </View>
        <TextInput
          style={styles.input}
          value={otp}
          onChangeText={(v) => setOtp(v.replace(/\D/g, "").slice(0, 6))}
          placeholder={devOtp ? `SMS code (demo: ${devOtp})` : "SMS verification code (6 digits)"}
          keyboardType="number-pad"
          maxLength={6}
          accessibilityLabel="SMS verification code"
        />
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
        {quick.map((q) => (
          <Pressable key={q} onPress={() => send(q)} style={styles.chip}>
            <Text style={styles.chipText}>{q}</Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        ref={listRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        data={messages}
        keyExtractor={(messageItem) => messageItem.id}
        renderItem={({ item }) => (
          <View
            style={{
              alignSelf: item.role === "user" ? "flex-end" : "flex-start",
              backgroundColor: item.role === "user" ? COLORS.ink : "#FFFFFF",
              borderWidth: item.role === "bot" ? 1 : 0,
              borderColor: "#E3E3E3",
              borderRadius: 16,
              padding: 12,
              maxWidth: "88%",
            }}
          >
            <Text style={{ fontFamily: "Inter_400Regular", color: item.role === "user" ? "#FFFFFF" : "#212121", fontSize: 14, lineHeight: 20 }}>{item.text}</Text>
          </View>
        )}
      />

      <View style={{ flexDirection: "row", gap: 8, padding: 12, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#E3E3E3" }}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          value={input}
          onChangeText={setInput}
          placeholder={language === "ny" ? "Lembani uthenga wanu…" : "Type your message…"}
          onSubmitEditing={() => send()}
          returnKeyType="send"
          accessibilityLabel="Type your message"
        />
        <Pressable
          onPress={() => send()}
          disabled={busy || !input.trim()}
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: busy || !input.trim() }}
          style={[styles.btn, styles.btnDark, { opacity: busy || !input.trim() ? 0.5 : 1 }]}
        >
          <Text style={styles.btnText}>{busy ? "…" : "Send"}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
