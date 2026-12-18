import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";

// MACRA palette (entire system): primary red #FE0002 with darker shades, a neutral
// gray scale (ink #212121 replaces pure black — easier on the eyes), charcoal #434343
// chrome, and white. Gray scale is pure neutral (R=G=B). Inter is loaded via
// @expo-google-fonts/inter in App.js.
export const COLORS = {
  primary: "#FE0002",
  red: "#FE0002",
  primaryDark: "#C40002",
  redDeep: "#D80000",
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
  textMuted: "#757575",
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
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  title: { fontFamily: FONTS.extraBold, fontSize: 22, fontWeight: "800", color: COLORS.ink },
  subtitle: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textSecondary, lineHeight: 20 },
  sectionTitle: { fontFamily: FONTS.bold, fontSize: 16, fontWeight: "700", color: COLORS.ink },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 8,
  },
  label: { fontFamily: FONTS.semiBold, fontSize: 12, fontWeight: "600", letterSpacing: 0.5, color: COLORS.gray700, textTransform: "uppercase" },
  input: {
    fontFamily: FONTS.regular,
    backgroundColor: COLORS.white,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52,
    fontSize: 16,
    color: COLORS.ink,
  },
  inputError: { borderColor: COLORS.charcoal, borderWidth: 2 },
  errorText: { fontFamily: FONTS.semiBold, fontSize: 13, fontWeight: "600", color: COLORS.primaryDark },
  btn: {
    backgroundColor: COLORS.primaryDark,
    borderRadius: 16,
    minHeight: 52,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  btnText: { fontFamily: FONTS.bold, color: COLORS.white, fontWeight: "700", fontSize: 16 },
  btnDark: { backgroundColor: COLORS.charcoal },
  btnGhost: { backgroundColor: COLORS.white, borderWidth: 1.5, borderColor: COLORS.borderStrong },
  btnGhostText: { fontFamily: FONTS.bold, color: COLORS.ink, fontWeight: "700", fontSize: 15 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  chip: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.white,
  },
  chipActive: { backgroundColor: COLORS.primaryDark, borderColor: "transparent" },
  chipText: { fontFamily: FONTS.semiBold, fontSize: 14, fontWeight: "600", color: COLORS.ink },
  chipTextActive: { fontFamily: FONTS.semiBold, color: COLORS.white },
  badge: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: COLORS.surface },
  badgeText: { fontFamily: FONTS.bold, fontSize: 12, fontWeight: "700", color: COLORS.ink },
  bannerError: { backgroundColor: "#FDECEC", borderColor: COLORS.charcoal, borderWidth: 1.5, borderRadius: 12, padding: 14 },
  bannerOk: { backgroundColor: COLORS.surface, borderColor: COLORS.gray400, borderWidth: 1.5, borderRadius: 12, padding: 14 },
  bannerText: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20, color: COLORS.ink },
});

export function Field({ label, error, required, hint, children }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>
        {label}
        {required ? <Text style={{ color: COLORS.primaryDark }}> *</Text> : null}
      </Text>
      {children}
      {hint ? (
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>{hint}</Text>
      ) : null}
      {error ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function TextField({ label, error, required, hint, ...props }) {
  return (
    <Field label={label} error={error} required={required} hint={hint}>
      <TextInput
        style={[styles.input, error ? styles.inputError : null]}
        placeholderTextColor={COLORS.gray500}
        accessibilityLabel={label}
        autoCorrect={false}
        {...props}
      />
    </Field>
  );
}

export function PrimaryButton({ title, onPress, loading, dark, ghost, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      android_ripple={ghost ? { color: "rgba(33,33,33,0.08)" } : { color: "rgba(255,255,255,0.25)" }}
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
          <Pressable
            key={opt}
            onPress={() => onChange(opt)}
            accessibilityRole="button"
            accessibilityLabel={opt.replaceAll("_", " ")}
            accessibilityState={{ selected: active }}
            android_ripple={{ color: active ? "rgba(255,255,255,0.25)" : "rgba(33,33,33,0.08)" }}
            style={({ pressed }) => [styles.chip, active ? styles.chipActive : null, pressed && { opacity: 0.85 }]}
          >
            <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{opt.replaceAll("_", " ")}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ConsentRow({ value, onChange }) {
  const toggle = () => onChange(!value);
  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="switch"
      accessibilityLabel="SMS / WhatsApp / Email alerts"
      accessibilityState={{ checked: Boolean(value) }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        minHeight: 52,
        paddingVertical: 8,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: FONTS.semiBold, fontSize: 15, fontWeight: "600", color: COLORS.ink }}>SMS / WhatsApp / Email alerts</Text>
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>
          Notify me when my parcel arrives and is collected.
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: COLORS.primaryDark, false: COLORS.gray300 }}
        thumbColor={COLORS.white}
        accessibilityLabel="SMS / WhatsApp / Email alerts"
      />
    </Pressable>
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
    // Complaint lifecycle
    OPEN: { bg: "#FEF3C7", fg: "#92400E" },
    UNDER_REVIEW: { bg: "#E8F0FE", fg: "#1A56DB" },
    ESCALATED: { bg: "#FDECEC", fg: "#B3261E" },
    RESOLVED: { bg: "#E6F4EA", fg: "#137333" },
    CLOSED: { bg: COLORS.surface, fg: COLORS.textSecondary },
    REJECTED: { bg: "#FDECEC", fg: "#B3261E" },
  };
  const tone = tones[status] || { bg: COLORS.surface, fg: COLORS.textSecondary };
  return (
    <View style={[styles.badge, { backgroundColor: tone.bg }]} accessibilityLabel={`Status: ${String(status || "").replaceAll("_", " ")}`}>
      <Text style={[styles.badgeText, { color: tone.fg }]}>{String(status || "").replaceAll("_", " ")}</Text>
    </View>
  );
}
