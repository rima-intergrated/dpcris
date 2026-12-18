import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { API_BASE_URL } from "../config";
import { login } from "../services/api";
import { COLORS, FONTS, PrimaryButton, styles, TextField } from "../components/ui";

export default function LoginScreen({ onLoggedIn }) {
  // No pre-filled credentials in shipped builds - agents type their own
  // operator account (prefills invite shared-account use in the field).
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await login(email.trim(), password);
      onLoggedIn(data.user);
    } catch (err) {
      setError(err.message || "Login failed. Check your email and password, then try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={[styles.screen, { backgroundColor: COLORS.charcoal }]} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={{ alignItems: "flex-start", marginTop: 24 }}>
        <View style={{ backgroundColor: COLORS.primary, borderRadius: 14, width: 52, height: 52, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: FONTS.black, fontSize: 24, fontWeight: "900", color: COLORS.white }}>D</Text>
        </View>
        <Text style={[styles.title, { marginTop: 14, color: COLORS.white }]}>DPCRIS Field Agent</Text>
        <Text style={[styles.subtitle, { color: COLORS.gray200 }]}>
          Offline-first parcel capture for MACRA-licensed courier operators. Sign in with your operator account - your
          tenant is bound to your login.
        </Text>
      </View>

      <View style={styles.card}>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="agent@mps.mw"
          autoComplete="email"
          textContentType="username"
          returnKeyType="next"
          required
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          placeholder="Password"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          required
        />
        <Pressable
          onPress={() => setShowPassword((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={showPassword ? "Hide password" : "Show password"}
          accessibilityState={{ expanded: showPassword }}
          hitSlop={8}
          style={({ pressed }) => ({ alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 4, opacity: pressed ? 0.7 : 1 })}
        >
          <Text style={{ fontFamily: FONTS.semiBold, fontSize: 14, color: COLORS.primaryDark }}>
            {showPassword ? "Hide password" : "Show password"}
          </Text>
        </Pressable>
        {error ? (
          <View style={styles.bannerError} accessibilityLiveRegion="assertive">
            <Text style={styles.bannerText}>{error}</Text>
          </View>
        ) : null}
        <PrimaryButton title="Sign in" onPress={submit} loading={busy} disabled={!email.trim() || !password} />
        {__DEV__ ? (
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>
            Demo (seeded): agent@mps.mw / Password123! · API: {API_BASE_URL}
          </Text>
        ) : (
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>
            Forgotten password? Ask your operator admin to reset it in the Command Centre.
          </Text>
        )}
      </View>
    </ScrollView>
  );
}
