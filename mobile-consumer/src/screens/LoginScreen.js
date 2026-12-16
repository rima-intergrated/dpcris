import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { api, setSession } from "../services/api";
import { COLORS, PrimaryButton, styles, TextField } from "../components/ui";

export default function LoginScreen({ onLoggedIn }) {
  const [mode, setMode] = useState("login"); // login | register
  const [fullName, setFullName] = useState("Test Consumer");
  const [email, setEmail] = useState("consumer@example.mw");
  const [phone, setPhone] = useState("+265888000111");
  const [password, setPassword] = useState("Password123!");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      let data;
      if (mode === "register") {
        data = await api.post("/auth/register", { fullName, email, phone, password });
        // register returns { user, ...tokens }
        await setSession(data);
        onLoggedIn(data.user);
      } else {
        data = await api.post("/auth/login", { email, password, audience: "consumer" });
        if (data.mfaRequired) throw new Error("MACRA accounts use the Command Centre, not this consumer app.");
        await setSession(data);
        onLoggedIn(data.user);
      }
    } catch (err) {
      setError(err.message || "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <View style={{ marginTop: 24 }}>
        <View style={{ backgroundColor: COLORS.primary, borderRadius: 14, width: 52, height: 52, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: "Inter_900Black", fontSize: 24, fontWeight: "900", color: "#FFFFFF" }}>D</Text>
        </View>
        <Text style={[styles.title, { marginTop: 14 }]}>Track your parcel</Text>
        <Text style={styles.subtitle}>
          DPCRIS Consumer — verified tracking, alerts, complaints with photo evidence, in English and Chichewa.
        </Text>
      </View>

      <View style={styles.card}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PrimaryButton title="Sign in" onPress={() => setMode("login")} ghost={mode !== "login"} dark={mode === "login"} />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton title="Register" onPress={() => setMode("register")} ghost={mode !== "register"} dark={mode === "register"} />
          </View>
        </View>

        {mode === "register" ? (
          <>
            <TextField label="Full name" value={fullName} onChangeText={setFullName} />
            <TextField label="Phone (used for parcel verification)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          </>
        ) : null}
        <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry />
        {error ? <View style={styles.bannerError}><Text style={styles.bannerText}>{error}</Text></View> : null}
        <PrimaryButton title={mode === "register" ? "Create account" : "Sign in"} onPress={submit} loading={busy} />
        <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: COLORS.textSecondary }}>
          Demo (seeded): consumer@example.mw / Password123! — phone +265888000111.
          Tracking itself only needs your tracking ID + parcel phone (OTP), no account required.
        </Text>
      </View>
    </ScrollView>
  );
}
