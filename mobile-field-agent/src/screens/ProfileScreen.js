import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { getIdBlockStatus } from "../db/database";
import { getOrCreateDeviceId, getStoredAgent } from "../services/api";
import { loadFieldConfig, refreshFieldConfig, resetFieldConfig, saveFieldConfig } from "../services/fieldConfig";
import { COLORS, FONTS, PrimaryButton, styles, TextField } from "../components/ui";

function DetailRow({ label, value, loading }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ fontFamily: FONTS.semiBold, fontSize: 12, letterSpacing: 0.5, color: COLORS.gray700, textTransform: "uppercase" }}>{label}</Text>
      <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: COLORS.ink, marginTop: 3 }}>
        {loading ? "Loading..." : value || "-"}
      </Text>
    </View>
  );
}

function OptionChip({ label, onRemove }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: COLORS.white, borderWidth: 1.5, borderColor: COLORS.borderStrong, borderRadius: 999, paddingLeft: 14, paddingRight: 4, minHeight: 44 }}>
      <Text style={{ fontFamily: FONTS.semiBold, fontSize: 14, color: COLORS.ink, maxWidth: 230 }} numberOfLines={1}>{label}</Text>
      <Text
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${label}`}
        hitSlop={6}
        style={{ fontFamily: FONTS.bold, fontSize: 18, color: COLORS.primaryDark, paddingHorizontal: 10, paddingVertical: 8 }}
      >
        ×
      </Text>
    </View>
  );
}

function OptionEditor({ title, hint, items, onAdd, onRemove, draft, setDraft, placeholder }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontFamily: FONTS.bold, fontSize: 15, color: COLORS.ink }}>{title}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {items.map((item) => (
          <OptionChip key={item} label={item} onRemove={() => onRemove(item)} />
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <TextField label={`Add ${title.toLowerCase()}`} value={draft} onChangeText={setDraft} placeholder={placeholder} />
        </View>
        <View style={{ paddingBottom: 2 }}>
          <PrimaryButton title="Add" onPress={onAdd} ghost disabled={!draft.trim()} />
        </View>
      </View>
      {hint ? <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>{hint}</Text> : null}
    </View>
  );
}

/**
 * Identity view + field-option management + sign out. User administration
 * deliberately does not live in this app (the operator admin manages accounts
 * in the web Command Centre).
 */
export default function ProfileScreen({ onSignOut }) {
  const [agent, setAgent] = useState(null);
  const [deviceId, setDeviceId] = useState("");
  const [block, setBlock] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [options, setOptions] = useState({ branches: [], serviceTypes: [], weightBands: [], dirty: false });
  const [branchName, setBranchName] = useState("");
  const [branchDistrict, setBranchDistrict] = useState("");
  const [serviceDraft, setServiceDraft] = useState("");
  const [weightDraft, setWeightDraft] = useState("");
  const [savingOptions, setSavingOptions] = useState(false);
  const [optionsNotice, setOptionsNotice] = useState("");
  const [optionsTone, setOptionsTone] = useState("ok"); // ok | error

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setAgent(await getStoredAgent().catch(() => null));
      setDeviceId(await getOrCreateDeviceId().catch(() => ""));
      setBlock(await getIdBlockStatus().catch(() => null));
      setOptions(await loadFieldConfig());
      const fresh = await refreshFieldConfig();
      if (fresh) setOptions((current) => ({ ...fresh, dirty: current.dirty }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const addBranch = () => {
    const name = branchName.trim();
    if (!name) return;
    if (options.branches.some((branch) => branch.name.toLowerCase() === name.toLowerCase())) {
      setOptionsTone("error");
      setOptionsNotice(`Branch "${name}" already exists.`);
      return;
    }
    setOptions((current) => ({
      ...current,
      branches: [...current.branches, { name, district: branchDistrict.trim() }],
    }));
    setBranchName("");
    setBranchDistrict("");
    setOptionsNotice("");
  };

  const addToList = (key, value, clear) => {
    const item = value.trim();
    if (!item) return;
    if (options[key].some((existing) => existing.toLowerCase() === item.toLowerCase())) {
      setOptionsTone("error");
      setOptionsNotice(`"${item}" already exists.`);
      return;
    }
    setOptions((current) => ({ ...current, [key]: [...current[key], item] }));
    clear("");
    setOptionsNotice("");
  };

  const saveOptions = async () => {
    setSavingOptions(true);
    setOptionsNotice("");
    try {
      const result = await saveFieldConfig(options);
      setOptions({ ...result.config, dirty: result.pending });
      setOptionsTone(result.pending ? "error" : "ok");
      setOptionsNotice(
        result.pending
          ? "Saved on this device. It will be pushed to the server automatically when a connection returns."
          : "Field options saved for your operator - they now appear in the capture and scan forms."
      );
    } catch {
      setOptionsTone("error");
      setOptionsNotice("Could not save field options. Try again.");
    } finally {
      setSavingOptions(false);
    }
  };

  const restoreDefaults = () => {
    Alert.alert("Reset field options?", "Branches, service types and weight bands return to the system defaults for your operator.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Reset",
        style: "destructive",
        onPress: async () => {
          setSavingOptions(true);
          try {
            const result = await resetFieldConfig();
            setOptions({ ...result.config, dirty: result.pending });
            setOptionsTone("ok");
            setOptionsNotice(result.pending ? "Reset on this device; will sync when online." : "Field options reset to defaults.");
          } catch {
            setOptionsTone("error");
            setOptionsNotice("Could not reset field options.");
          } finally {
            setSavingOptions(false);
          }
        },
      },
    ]);
  };

  const confirmSignOut = () => {
    Alert.alert(
      "Sign out?",
      "Anything still in the offline queue will stay on this device until this account signs in again and syncs.",
      [
        { text: "Stay signed in", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: () => onSignOut?.() },
      ]
    );
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await refresh(); setRefreshing(false); }} />
      }
    >
      <Text style={styles.title}>My profile</Text>
      <Text style={styles.subtitle}>
        Your organisation is bound to your login. If your access changes, your operator admin updates it in the
        Command Centre - suspended accounts are blocked at next sign-in and on sync.
      </Text>

      <View style={[styles.card, { marginTop: 4 }]}>
        <DetailRow label="Name" value={agent?.fullName} loading={loading} />
        <DetailRow label="Email" value={agent?.email} loading={loading} />
        <DetailRow label="Staff code" value={agent?.staffCode} loading={loading} />
        <DetailRow label="Role" value={agent?.role ? agent.role.replaceAll("_", " ") : null} loading={loading} />
        <DetailRow label="This device" value={deviceId} loading={loading} />
      </View>

      <View style={[styles.card, { marginTop: 12 }]}>
        <DetailRow
          label="Tracking ID block"
          value={
            block
              ? `${block.operator_code} ${block.year} · #${block.next_sequence}-${block.end_sequence} (${block.remaining} left)`
              : "None reserved yet - connect once to reserve your first block"
          }
          loading={loading}
        />
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textSecondary, lineHeight: 19 }}>
          Parcels captured offline use the next number in this block, so the printed QR/barcode label is final
          from the moment you capture - nothing is reprinted after sync.
        </Text>
      </View>

      <View style={[styles.card, { marginTop: 12, gap: 14 }]}>
        <View>
          <Text style={[styles.sectionTitle, { fontSize: 18 }]}>Field options</Text>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary, marginTop: 2 }}>
            Branches, service types and weight bands shown in the capture and scan forms for your operator.
            {options.dirty ? " Pending sync - your latest edits will upload when online." : ""}
          </Text>
        </View>

        {optionsNotice ? (
          <View style={optionsTone === "error" ? styles.bannerWarn : styles.bannerOk} accessibilityLiveRegion="polite">
            <Text style={styles.bannerText}>{optionsNotice}</Text>
          </View>
        ) : null}

        <Text style={{ fontFamily: FONTS.bold, fontSize: 15, color: COLORS.ink }}>Branches</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {options.branches.map((branch) => (
            <OptionChip
              key={branch.name}
              label={branch.district ? `${branch.name} · ${branch.district}` : branch.name}
              onRemove={() => setOptions((current) => ({ ...current, branches: current.branches.filter((entry) => entry.name !== branch.name) }))}
            />
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <View style={{ flex: 1.4 }}>
            <TextField label="Add branch" value={branchName} onChangeText={setBranchName} placeholder="e.g. Mzuzu Hub" autoCapitalize="words" />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="District" value={branchDistrict} onChangeText={setBranchDistrict} placeholder="e.g. Mzuzu" autoCapitalize="words" />
          </View>
          <View style={{ paddingBottom: 2 }}>
            <PrimaryButton title="Add" onPress={addBranch} ghost disabled={!branchName.trim()} />
          </View>
        </View>

        <OptionEditor
          title="Service types"
          items={options.serviceTypes}
          onAdd={() => addToList("serviceTypes", serviceDraft, setServiceDraft)}
          onRemove={(item) => setOptions((current) => ({ ...current, serviceTypes: current.serviceTypes.filter((entry) => entry !== item) }))}
          draft={serviceDraft}
          setDraft={setServiceDraft}
          placeholder="e.g. BULK"
          hint="Shorthand is fine (STANDARD, EXPRESS…) - they appear as chips in the capture form."
        />

        <OptionEditor
          title="Weight bands"
          items={options.weightBands}
          onAdd={() => addToList("weightBands", weightDraft, setWeightDraft)}
          onRemove={(item) => setOptions((current) => ({ ...current, weightBands: current.weightBands.filter((entry) => entry !== item) }))}
          draft={weightDraft}
          setDraft={setWeightDraft}
          placeholder="e.g. 20-50kg"
          hint="Keep at least one band. Tariff lookups match the band text exactly."
        />

        <PrimaryButton title="Save field options" onPress={saveOptions} loading={savingOptions} success />
        <PrimaryButton title="Reset to system defaults" onPress={restoreDefaults} ghost disabled={savingOptions} />
      </View>

      {onSignOut ? (
        <View style={{ marginTop: 12 }}>
          <PrimaryButton title="Sign out" onPress={confirmSignOut} ghost />
        </View>
      ) : null}
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}
