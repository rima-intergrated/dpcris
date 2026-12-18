import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { api, setSession } from "../services/api";
import { COLORS, FONTS, PrimaryButton, styles, TextField } from "../components/ui";

export default function LoginScreen({ onLoggedIn }) {
  const [mode, setMode] = useState("login"); // login | register
  // Seeded demo values only in development builds.
  const [fullName, setFullName] = useState(__DEV__ ? "Test Consumer" : "");
  const [email, setEmail] = useState(__DEV__ ? "consumer@example.mw" : "");
  const [phone, setPhone] = useState(__DEV__ ? "+265888000111" : "");
  const [password, setPassword] = useState(__DEV__ ? "Password123!" : "");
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
      setError(err.message || "Authentication failed. Check your details and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={{ marginTop: 24 }}>
        <View style={{ backgroundColor: COLORS.primary, borderRadius: 14, width: 52, height: 52, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: FONTS.black, fontSize: 24, fontWeight: "900", color: COLORS.white }}>D</Text>
        </View>
        <Text style={[styles.title, { marginTop: 14 }]}>Track your parcel</Text>
        <Text style={styles.subtitle}>
          DPCRIS Consumer - verified tracking, alerts, complaints with photo evidence, in English and Chichewa.
        </Text>
      </View>

      <View style={styles.card}>
        <View style={{ flexDirection: "row", gap: 8 }} accessibilityLabel="Sign in or register">
          <View style={{ flex: 1 }}>
            <PrimaryButton title="Sign in" onPress={() => setMode("login")} ghost={mode !== "login"} dark={mode === "login"} />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton title="Register" onPress={() => setMode("register")} ghost={mode !== "register"} dark={mode === "register"} />
          </View>
        </View>

        {mode === "register" ? (
          <>
            <TextField label="Full name" value={fullName} onChangeText={setFullName} autoCapitalize="words" autoComplete="name" />
            <TextField
              label="Phone (used for parcel verification)"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              autoComplete="tel"
              placeholder="+265… or 0888…"
            />
          </>
        ) : null}
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="username"
          hint={mode === "login" ? "Sign in with the email you registered with." : undefined}
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === "register" ? "new-password" : "current-password"}
          hint={mode === "register" ? "At least 8 characters." : undefined}
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        {error ? (
          <View style={styles.bannerError} accessibilityLiveRegion="assertive"><Text style={styles.bannerText}>{error}</Text></View>
        ) : null}
        <PrimaryButton title={mode === "register" ? "Create account" : "Sign in"} onPress={submit} loading={busy} />
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>
          {__DEV__ ? "Demo (seeded, dev only): consumer@example.mw / Password123! - phone +265888000111. " : ""}
          Tracking itself only needs your tracking ID + parcel phone (OTP), no account required.
        </Text>
      </View>
    </ScrollView>
  );
}
