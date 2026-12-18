import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { enqueueParcel, issueNextTrackingId, syncPending } from "../services/syncEngine";
import Barcode from "../components/Barcode";
import { createIdempotencyKey, hasErrors, provisionalQrPayload, validateParcelForm } from "../utils/backoff";
import { loadFieldConfig, refreshFieldConfig } from "../services/fieldConfig";
import {
  ConsentRow,
  COLORS,
  FONTS,
  PrimaryButton,
  SelectField,
  styles,
  TextField,
} from "../components/ui";

const FALLBACK_DISTRICTS = ["Lilongwe", "Blantyre", "Mzuzu", "Zomba", "Dedza", "Kasungu"];

const initialForm = {
  origin: "Lilongwe Post Office",
  originDistrict: "Lilongwe",
  destination: "Blantyre Post Office",
  destinationDistrict: "Blantyre",
  serviceType: "STANDARD",
  weightBand: "0-1kg",
  weightKg: "",
  senderName: "",
  senderPhone: "",
  senderEmail: "",
  senderAddress: "",
  receiverName: "",
  receiverPhone: "",
  receiverEmail: "",
  receiverAddress: "",
  notificationConsent: true,
};

export default function CaptureScreen({ onQueued }) {
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null); // { idempotencyKey, trackingId?, remaining? }
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState("ok"); // ok | error
  // Branches / service types / weight bands are operator-configurable
  // (Profile -> Field options); cached offline with built-in defaults.
  const [options, setOptions] = useState({ branches: [], serviceTypes: [], weightBands: [], dirty: false });
  const scrollRef = useRef(null);

  useEffect(() => {
    let alive = true;
    loadFieldConfig().then((config) => alive && setOptions(config));
    refreshFieldConfig().then((fresh) => {
      if (alive && fresh) setOptions((current) => ({ ...fresh, dirty: current.dirty }));
    });
    return () => {
      alive = false;
    };
  }, []);

  const branchOptions = useMemo(
    () => options.branches.map((branch) => ({ value: branch.name, label: branch.name, hint: branch.district || undefined })),
    [options.branches]
  );
  const districts = useMemo(() => {
    const fromBranches = [...new Set(options.branches.map((branch) => branch.district).filter(Boolean))];
    return fromBranches.length ? fromBranches : FALLBACK_DISTRICTS;
  }, [options.branches]);

  const pickBranch = (side, name) => {
    const branch = options.branches.find((option) => option.name === name);
    setForm((currentForm) => ({
      ...currentForm,
      [side]: name,
      [`${side}District`]: branch?.district || currentForm[`${side}District`],
    }));
  };

  const scrollToTop = () => {
    // Wait a tick so the saved-card/notice render before scrolling to it.
    setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), 60);
  };

  const setFormField = (fieldName) => (value) =>
    setForm((currentForm) => ({ ...currentForm, [fieldName]: value }));

  const payload = useMemo(
    () => ({
      ...form,
      weightKg: form.weightKg ? Number(form.weightKg) : undefined,
      senderEmail: form.senderEmail || undefined,
      senderAddress: form.senderAddress || undefined,
      receiverEmail: form.receiverEmail || undefined,
      receiverAddress: form.receiverAddress || undefined,
      consentSource: "FIELD_APP",
      consentEvidence: form.notificationConsent ? "checkbox-confirmed" : undefined,
    }),
    [form]
  );

  const errorCount = Object.values(errors).filter(Boolean).length;

  const submit = async () => {
    const validation = validateParcelForm(form);
    setErrors(validation);
    if (hasErrors(validation)) {
      scrollToTop();
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const idempotencyKey = createIdempotencyKey();
      // Issue the FINAL tracking ID now from this device's reserved block
      // (works offline; the printed label never needs reprinting after sync).
      // Falls back to a provisional code only before any block was reserved.
      const issued = await issueNextTrackingId().catch(() => null);
      await enqueueParcel({
        ...payload,
        idempotencyKey,
        ...(issued ? { trackingId: issued.trackingId, deviceId: issued.deviceId } : {}),
      });
      setSaved({ idempotencyKey, trackingId: issued?.trackingId || null, remaining: issued?.remaining });
      // Try to sync immediately; if offline it stays queued with backoff.
      const result = await syncPending().catch((e) => ({ synced: 0, failed: 0, networkError: e.message }));
      setNoticeTone("ok");
      if (result.createdTrackingIds?.[idempotencyKey]) {
        setSaved({ idempotencyKey, trackingId: result.createdTrackingIds[idempotencyKey], remaining: issued?.remaining });
        setNotice(`Synced - tracking ID ${result.createdTrackingIds[idempotencyKey]} assigned.`);
      } else if (issued) {
        setNotice(
          `Final tracking ID ${issued.trackingId} assigned on this device.` +
            (issued.remaining <= 10
              ? " Your ID block is running low and will renew on next connection."
              : " It will sync automatically when a connection returns (no duplicates).")
        );
      } else if (result.networkError) {
        setNotice("Saved offline. It will sync automatically when a connection returns (no duplicates).");
      } else {
        setNotice("Saved to the secure offline queue. Sync will retry with backoff.");
      }
      // Reset for the next parcel so an accidental second tap on Save cannot
      // duplicate this capture under a fresh idempotency key.
      setForm(initialForm);
      setErrors({});
      onQueued?.();
      scrollToTop();
    } catch (err) {
      setNoticeTone("error");
      setNotice(err.message || "Failed to save parcel locally. Nothing was queued - please try again.");
      scrollToTop();
    } finally {
      setBusy(false);
    }
  };

  const captureNext = () => {
    setSaved(null);
    setNotice("");
    setErrors({});
    setForm(initialForm);
    scrollToTop();
  };

  const qrValue = saved?.trackingId || (saved ? provisionalQrPayload(saved.idempotencyKey) : null);

  return (
    <View style={{ flex: 1, backgroundColor: "#EEEEEE" }}>
      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Capture parcel</Text>
        <Text style={styles.subtitle}>
          Works fully offline: the parcel is stored on-device with an idempotency key and synced when
          connectivity returns. Consent is recorded explicitly per the Data Protection Act, 2024.
        </Text>

        {notice ? (
          <View style={noticeTone === "error" ? styles.bannerError : styles.bannerOk} accessibilityLiveRegion="polite">
            <Text style={styles.bannerText}>{notice}</Text>
          </View>
        ) : null}

        {qrValue ? (
          <View style={[styles.card, { alignItems: "center" }]}>
            <Text style={[styles.sectionTitle, { alignSelf: "flex-start" }]}>Parcel saved - print this label</Text>
            <QRCode value={qrValue} size={190} />
            {saved.trackingId ? (
              <View style={{ width: "100%", marginTop: 10 }}>
                <Barcode value={saved.trackingId} height={52} />
              </View>
            ) : null}
            <Text style={{ fontFamily: "Inter_800ExtraBold", fontWeight: "800", fontSize: 20, color: "#212121", marginTop: 10, textAlign: "center" }}>
              {saved.trackingId || "PENDING - provisional code"}
            </Text>
            {saved.trackingId ? (
              <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 18, color: "#424242", textAlign: "center" }}>
                Final label - print/keep with the parcel. Couriers scan the QR or barcode for status updates.
                {saved.remaining != null && saved.remaining <= 10 ? " ID block running low: renews on next connection." : ""}
              </Text>
            ) : (
              <View style={[styles.bannerWarn, { alignSelf: "stretch" }]}>
                <Text style={[styles.bannerText, { fontWeight: "700" }]}>
                  Warning: no ID block reserved yet (first sign-in needs connectivity once). Do not rely on this
                  provisional QR - it is replaced after sync. Keep the parcel details in the Queue tab.
                </Text>
              </View>
            )}
            <View style={{ alignSelf: "stretch", marginTop: 6 }}>
              <PrimaryButton title="Capture next parcel" onPress={captureNext} ghost />
            </View>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Route</Text>
          <SelectField
            label="Origin branch"
            options={branchOptions}
            value={form.origin}
            onChange={(name) => pickBranch("origin", name)}
            searchable
            required
            hint="Tap to open the branch list (searchable). Picking a branch also sets its district."
          />
          <SelectField label="Origin district" options={districts} value={form.originDistrict} onChange={setFormField("originDistrict")} required />
          <SelectField
            label="Destination branch"
            options={branchOptions}
            value={form.destination}
            onChange={(name) => pickBranch("destination", name)}
            searchable
            required
          />
          <SelectField label="Destination district" options={districts} value={form.destinationDistrict} onChange={setFormField("destinationDistrict")} required />
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>
            Missing a branch? Add it in Profile {">"} Field options.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Service &amp; weight</Text>
          <SelectField label="Service type" options={options.serviceTypes} value={form.serviceType} onChange={setFormField("serviceType")} required />
          <SelectField label="Weight band" options={options.weightBands} value={form.weightBand} onChange={setFormField("weightBand")} required />
          <TextField label="Weight (kg, optional)" value={form.weightKg} onChangeText={setFormField("weightKg")} keyboardType="decimal-pad" placeholder="0.8" />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Sender</Text>
          <TextField label="Sender name" value={form.senderName} onChangeText={setFormField("senderName")} error={errors.senderName} required autoCapitalize="words" returnKeyType="next" />
          <TextField label="Sender phone" value={form.senderPhone} onChangeText={setFormField("senderPhone")} error={errors.senderPhone} keyboardType="phone-pad" placeholder="+265 88..." required autoComplete="tel" />
          <TextField label="Sender email (optional)" value={form.senderEmail} onChangeText={setFormField("senderEmail")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <TextField label="Sender address (optional)" value={form.senderAddress} onChangeText={setFormField("senderAddress")} autoCapitalize="words" />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Receiver</Text>
          <TextField label="Receiver name" value={form.receiverName} onChangeText={setFormField("receiverName")} error={errors.receiverName} required autoCapitalize="words" returnKeyType="next" />
          <TextField label="Receiver phone" value={form.receiverPhone} onChangeText={setFormField("receiverPhone")} error={errors.receiverPhone} keyboardType="phone-pad" placeholder="+265 99..." required autoComplete="tel" />
          <TextField label="Receiver email (optional)" value={form.receiverEmail} onChangeText={setFormField("receiverEmail")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <TextField label="Receiver address (optional)" value={form.receiverAddress} onChangeText={setFormField("receiverAddress")} autoCapitalize="words" />
          <ConsentRow value={form.notificationConsent} onChange={setFormField("notificationConsent")} />
        </View>

        <View style={{ height: 8 }} />
      </ScrollView>

      <View style={{ backgroundColor: "#FFFFFF", borderTopWidth: 1.5, borderTopColor: "#CFCFCF", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 8 }}>
        {errorCount > 0 ? (
          <View style={styles.bannerError} accessibilityLiveRegion="assertive">
            <Text style={styles.bannerText}>
              {errorCount} field{errorCount === 1 ? "" : "s"} need{errorCount === 1 ? "s" : ""} attention - check the highlighted fields above.
            </Text>
          </View>
        ) : null}
        <PrimaryButton title="Save parcel (offline-safe)" onPress={submit} loading={busy} success />
      </View>
    </View>
  );
}
