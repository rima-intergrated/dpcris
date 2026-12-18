import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";

// MACRA palette (entire system): primary red #FE0002 with darker shades, a neutral
// gray scale (ink #212121 replaces pure black — easier on the eyes), and white.
// Gray scale is pure neutral (R=G=B). Inter is loaded via @expo-google-fonts/inter in App.js.
export const COLORS = {
  primary: "#FE0002",
  red: "#FE0002",
  primaryDark: "#C40002",
  redDeep: "#8F0002",
  ink: "#212121",
  white: "#FFFFFF",
  charcoal: "#434343",
  background: "#EEEEEE",
  surface: "#F1F1F1",
  surfaceStrong: "#EEEEEE",
  gray900: "#212121",
  gray800: "#2E2E2E",
  gray700: "#424242",
  gray600: "#5C5C5C",
  gray500: "#757575",
  gray400: "#9E9E9E",
  gray300: "#CFCFCF",
  gray200: "#E3E3E3",
  gray100: "#F1F1F1",
  gray50: "#F8F8F8",
  text: "#212121",
  textSecondary: "#5C5C5C",
  textMuted: "#9E9E9E",
  border: "#E3E3E3",
  borderStrong: "#CFCFCF",
  error: "#C40002",
  success: "#424242",
  warning: "#C40002",
};

export const FONTS = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semiBold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  extraBold: "Inter_800ExtraBold",
  black: "Inter_900Black",
};

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  container: { padding: 16, gap: 12 },
  title: { fontFamily: FONTS.extraBold, fontSize: 20, fontWeight: "800", color: COLORS.ink },
  subtitle: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textSecondary, lineHeight: 18 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 6,
  },
  label: { fontFamily: FONTS.semiBold, fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: COLORS.textSecondary, textTransform: "uppercase" },
  input: {
    fontFamily: FONTS.regular,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: COLORS.ink,
  },
  errorText: { fontFamily: FONTS.regular, fontSize: 12, color: COLORS.primaryDark },
  btn: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  btnText: { fontFamily: FONTS.bold, color: COLORS.white, fontWeight: "700", fontSize: 15 },
  btnDark: { backgroundColor: COLORS.gray800 },
  btnGhost: { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.borderStrong },
  btnGhostText: { fontFamily: FONTS.bold, color: COLORS.ink, fontWeight: "700", fontSize: 14 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: COLORS.borderStrong, backgroundColor: COLORS.white },
  chipActive: { backgroundColor: COLORS.primary, borderColor: "transparent" },
  chipText: { fontFamily: FONTS.semiBold, fontSize: 13, fontWeight: "600", color: COLORS.ink },
  chipTextActive: { fontFamily: FONTS.semiBold, color: COLORS.white },
  badge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: COLORS.surface },
  badgeText: { fontFamily: FONTS.bold, fontSize: 11, fontWeight: "700", color: COLORS.ink },
  bannerError: { backgroundColor: "rgba(254,0,2,0.08)", borderColor: COLORS.borderStrong, borderWidth: 1, borderRadius: 10, padding: 12 },
  bannerOk: { backgroundColor: COLORS.surface, borderColor: COLORS.gray300, borderWidth: 1, borderRadius: 10, padding: 12 },
  bannerText: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.ink },
});

export function Field({ label, error, children }) {
  return (
    <View style={{ gap: 5 }}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

export function TextField({ label, error, ...props }) {
  return (
    <Field label={label} error={error}>
      <TextInput style={styles.input} placeholderTextColor={COLORS.textMuted} {...props} />
    </Field>
  );
}

export function PrimaryButton({ title, onPress, loading, dark, ghost, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.btn,
        dark ? styles.btnDark : null,
        ghost ? styles.btnGhost : null,
        pressed && { opacity: 0.85 },
        (disabled || loading) && { opacity: 0.55 },
      ]}
    >
      {loading ? <ActivityIndicator color={ghost ? COLORS.ink : COLORS.white} /> : null}
      <Text style={ghost ? styles.btnGhostText : styles.btnText}>{title}</Text>
    </Pressable>
  );
}

export function ChipSelector({ options, value, onChange }) {
  return (
    <View style={styles.chipRow}>
      {options.map((opt) => {
        const active = opt === value;
        return (
          <Pressable key={opt} onPress={() => onChange(opt)} style={[styles.chip, active ? styles.chipActive : null]}>
            <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{opt.replaceAll("_", " ")}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ConsentRow({ value, onChange }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: FONTS.semiBold, fontSize: 14, fontWeight: "600", color: COLORS.ink }}>SMS / WhatsApp / Email alerts</Text>
        <Text style={{ fontFamily: FONTS.regular, fontSize: 12, color: COLORS.textSecondary }}>Notify me when my parcel arrives and is collected.</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: COLORS.primary }} />
    </View>
  );
}

export function StatusBadge({ status }) {
  // Semantic status tints (same hues as web/field): green = arrived/collected
  // or on-time, amber = in-transit/at-risk, blue = dispatched, red = returned/delayed.
  const tones = {
    COLLECTED: { bg: "#E6F4EA", fg: "#137333" },
    ARRIVED: { bg: "#E6F4EA", fg: "#137333" },
    ON_TIME: { bg: "#E6F4EA", fg: "#137333" },
    IN_TRANSIT: { bg: "#FEF3C7", fg: "#92400E" },
    AT_RISK: { bg: "#FEF3C7", fg: "#92400E" },
    DISPATCHED: { bg: "#E8F0FE", fg: "#1A56DB" },
    RETURNED: { bg: "#FDECEC", fg: "#B3261E" },
    DELAYED: { bg: "#FDECEC", fg: "#B3261E" },
  };
  const tone = tones[status] || { bg: COLORS.surface, fg: COLORS.textSecondary };
  return (
    <View style={[styles.badge, { backgroundColor: tone.bg }]}>
      <Text style={[styles.badgeText, { color: tone.fg }]}>{String(status || "").replaceAll("_", " ")}</Text>
    </View>
  );
}
