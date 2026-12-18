import React, { useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";

// MACRA palette (entire system): primary red #FE0002 with darker shades, a neutral
// gray scale (ink #212121 replaces pure black — easier on the eyes), and white.
// Gray scale is pure neutral (R=G=B). Inter is loaded via @expo-google-fonts/inter in App.js.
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
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  title: { fontFamily: FONTS.extraBold, fontSize: 22, fontWeight: "800", color: COLORS.ink },
  subtitle: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textSecondary, lineHeight: 20 },
  sectionTitle: { fontFamily: FONTS.bold, fontSize: 16, fontWeight: "700", color: COLORS.ink, marginBottom: 2 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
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
    // 16px minimum avoids iOS focus auto-zoom; minHeight 52 is glove-friendly.
    minHeight: 52,
    paddingVertical: 12,
    fontSize: 16,
    color: COLORS.ink,
  },
  inputError: { borderColor: COLORS.charcoal, borderWidth: 2 },
  errorText: { fontFamily: FONTS.semiBold, fontSize: 13, fontWeight: "600", color: COLORS.primaryDark },
  btn: {
    // primaryDark (#C40002) gives white text ~6.3:1 contrast outdoors vs ~4:1 on the bright brand red.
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
  btnSuccess: { backgroundColor: "#137333" },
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
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
  },
  badgeText: { fontFamily: FONTS.bold, fontSize: 12, fontWeight: "700", color: COLORS.ink },
  bannerError: { backgroundColor: "#FDECEC", borderColor: COLORS.charcoal, borderWidth: 1.5, borderRadius: 12, padding: 14 },
  bannerOk: { backgroundColor: COLORS.surface, borderColor: COLORS.gray400, borderWidth: 1.5, borderRadius: 12, padding: 14 },
  bannerWarn: { backgroundColor: "#FFF4E5", borderColor: COLORS.charcoal, borderWidth: 1.5, borderRadius: 12, padding: 14 },
  bannerText: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20, color: COLORS.ink },
});

export function Field({ label, error, required, children }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>
        {label}
        {required ? <Text style={{ color: COLORS.primaryDark }}> *</Text> : null}
      </Text>
      {children}
      {error ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function TextField({ label, error, required, ...props }) {
  return (
    <Field label={label} error={error} required={required}>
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

export function PrimaryButton({ title, onPress, loading, dark, ghost, success, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      android_ripple={!ghost ? { color: "rgba(255,255,255,0.25)" } : { color: "rgba(33,33,33,0.08)" }}
      style={({ pressed }) => [
        styles.btn,
        dark ? styles.btnDark : null,
        success ? styles.btnSuccess : null,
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
            android_ripple={{ color: active ? "rgba(255,255,255,0.25)" : "rgba(33,33,33,0.08)", borderless: false }}
            style={({ pressed }) => [styles.chip, active ? styles.chipActive : null, pressed && { opacity: 0.85 }]}
          >
            <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
              {opt.replaceAll("_", " ")}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Dropdown-style select field (React Native has no native <select>): the
 * closed control looks like an input with a chevron; tapping opens a bottom
 * sheet with an optional search box (for long lists like branches), 52dp
 * rows and a check mark on the selected option.
 *
 * options: string[] or { value, label, hint }[]
 */
export function SelectField({ label, options = [], value, onChange, placeholder = "Select...", searchable, required, hint, disabled }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const items = useMemo(
    () => options.map((opt) => (typeof opt === "string" ? { value: opt, label: opt } : opt)),
    [options]
  );
  const selected = items.find((opt) => opt.value === value);
  const showSearch = searchable ?? items.length > 8;
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? items.filter((opt) => `${opt.label} ${opt.hint || ""}`.toLowerCase().includes(needle))
    : items;

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>
        {label}
        {required ? <Text style={{ color: COLORS.primaryDark }}> *</Text> : null}
      </Text>
      <Pressable
        onPress={() => !disabled && setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label || placeholder}`}
        accessibilityHint="Opens a list of options"
        accessibilityState={{ disabled: Boolean(disabled), expanded: open }}
        style={({ pressed }) => [
          styles.input,
          { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
          pressed && { opacity: 0.85 },
          disabled && { opacity: 0.6 },
        ]}
      >
        <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONTS.regular, fontSize: 16, color: selected ? COLORS.ink : COLORS.gray500 }}>
          {selected ? selected.label : placeholder}
        </Text>
        <Text style={{ fontFamily: FONTS.semiBold, fontSize: 13, color: COLORS.gray600 }}>▾</Text>
      </Pressable>
      {hint ? (
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>{hint}</Text>
      ) : null}

      <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(33,33,33,0.55)", justifyContent: "flex-end" }} onPress={close} accessibilityLabel="Close options" accessibilityRole="button">
          <Pressable
            onPress={() => {}}
            accessibilityViewIsModal
            style={{ backgroundColor: COLORS.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: "78%", paddingBottom: 18 }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingTop: 14, paddingBottom: 6 }}>
              <Text style={{ fontFamily: FONTS.bold, fontSize: 17, color: COLORS.ink, flex: 1 }} numberOfLines={1}>{label}</Text>
              <Pressable
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel="Close"
                hitSlop={8}
                style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
              >
                <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: COLORS.primaryDark }}>Close</Text>
              </Pressable>
            </View>

            {showSearch ? (
              <View style={{ paddingHorizontal: 18, paddingBottom: 8 }}>
                <TextInput
                  style={styles.input}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={`Search ${label.toLowerCase()}...`}
                  placeholderTextColor={COLORS.gray500}
                  accessibilityLabel={`Search ${label}`}
                  autoCorrect={false}
                />
              </View>
            ) : null}

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 8 }}>
              {filtered.map((opt) => {
                const active = opt.value === value;
                return (
                  <Pressable
                    key={String(opt.value)}
                    onPress={() => {
                      onChange?.(opt.value);
                      close();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={opt.label}
                    accessibilityState={{ selected: active }}
                    android_ripple={{ color: "rgba(33,33,33,0.08)" }}
                    style={({ pressed }) => ({
                      minHeight: 52,
                      borderRadius: 14,
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      backgroundColor: active ? "#F1F1F1" : pressed ? "#F8F8F8" : "transparent",
                    })}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: active ? FONTS.bold : FONTS.medium, fontSize: 16, fontWeight: active ? "700" : "500", color: COLORS.ink }}>
                        {opt.label}
                      </Text>
                      {opt.hint ? (
                        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textSecondary }}>{opt.hint}</Text>
                      ) : null}
                    </View>
                    {active ? <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: COLORS.primaryDark }}>✓</Text> : null}
                  </Pressable>
                );
              })}
              {!filtered.length ? (
                <Text style={{ fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textSecondary, textAlign: "center", paddingVertical: 24 }}>
                  Nothing matches "{query}".
                </Text>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export function ConsentRow({ value, onChange }) {
  const toggle = () => onChange(!value);
  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="switch"
      accessibilityLabel="Customer notification consent"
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
        <Text style={{ fontFamily: FONTS.semiBold, fontSize: 15, fontWeight: "600", color: COLORS.ink }}>
          Customer notification consent
        </Text>
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>
          SMS/WhatsApp/email alerts on arrival &amp; collection (Data Protection Act, 2024)
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: COLORS.primaryDark, false: COLORS.gray300 }}
        thumbColor={COLORS.white}
        accessibilityLabel="Customer notification consent"
      />
    </Pressable>
  );
}
