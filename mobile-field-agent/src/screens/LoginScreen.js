import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { API_BASE_URL } from "../config";
import { login } from "../services/api";
import { COLORS, PrimaryButton, styles, TextField } from "../components/ui";

export default function LoginScreen({ onLoggedIn }) {
  const [email, setEmail] = useState("agent@mps.mw");
  const [password, setPassword] = useState("Password123!");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const data = await login(email.trim(), password);
      onLoggedIn(data.user);
    } catch (err) {
      setError(err.message || "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <View style={{ alignItems: "flex-start", marginTop: 24 }}>
        <View style={{ backgroundColor: COLORS.primary, borderRadius: 14, width: 52, height: 52, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: "Inter_900Black", fontSize: 24, fontWeight: "900", color: COLORS.white }}>D</Text>
        </View>
        <Text style={[styles.title, { marginTop: 14 }]}>DPCRIS Field Agent</Text>
        <Text style={styles.subtitle}>
          Offline-first parcel capture for MACRA-licensed courier operators. Sign in with your operator account — your
          tenant is bound to your login.
        </Text>
      </View>

      <View style={styles.card}>
        <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="agent@mps.mw" />
        <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" />
        {error ? (
          <View style={styles.bannerError}><Text style={styles.bannerText}>{error}</Text></View>
        ) : null}
        <PrimaryButton title="Sign in" onPress={submit} loading={busy} />
        <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: COLORS.textSecondary }}>
          Demo (seeded): agent@mps.mw / Password123! · API: {API_BASE_URL}
        </Text>
      </View>
    </ScrollView>
  );
}
