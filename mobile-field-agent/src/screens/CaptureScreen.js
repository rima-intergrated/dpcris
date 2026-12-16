import React, { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { enqueueParcel, issueNextTrackingId, syncPending } from "../services/syncEngine";
import Barcode from "../components/Barcode";
import { createIdempotencyKey, hasErrors, provisionalQrPayload, validateParcelForm } from "../utils/backoff";
import {
  ChipSelector,
  ConsentRow,
  Field,
  PrimaryButton,
  styles,
  TextField,
} from "../components/ui";

const SERVICE_TYPES = ["STANDARD", "EXPRESS", "SAME_DAY", "OVERNIGHT", "ECONOMY"];
const WEIGHT_BANDS = ["0-1kg", "1-5kg", "5-10kg", "10-20kg"];
const DISTRICTS = ["Lilongwe", "Blantyre", "Mzuzu", "Zomba", "Deadara", "Kasungu"];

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

  const submit = async () => {
    const validation = validateParcelForm(form);
    setErrors(validation);
    if (hasErrors(validation)) return;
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
      if (result.createdTrackingIds?.[idempotencyKey]) {
        setSaved({ idempotencyKey, trackingId: result.createdTrackingIds[idempotencyKey], remaining: issued?.remaining });
        setNotice(`Synced â€” tracking ID ${result.createdTrackingIds[idempotencyKey]} assigned.`);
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
      onQueued?.();
    } catch (err) {
      setNotice(err.message || "Failed to save parcel locally.");
    } finally {
      setBusy(false);
    }
  };

  const qrValue = saved?.trackingId || (saved ? provisionalQrPayload(saved.idempotencyKey) : null);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Text style={styles.title}>Capture parcel</Text>
      <Text style={styles.subtitle}>
        Works fully offline: the parcel is stored on-device with an idempotency key and synced when
        connectivity returns. Consent is recorded explicitly per the Data Protection Act, 2024.
      </Text>

      {notice ? (
        <View style={styles.bannerOk}><Text style={styles.bannerText}>{notice}</Text></View>
      ) : null}

      {qrValue ? (
        <View style={[styles.card, { alignItems: "center" }]}>
          <QRCode value={qrValue} size={180} />
          {saved.trackingId ? (
            <View style={{ width: "100%", marginTop: 10 }}>
              <Barcode value={saved.trackingId} height={52} />
            </View>
          ) : null}
          <Text style={{ fontFamily: "Inter_800ExtraBold", fontWeight: "800", color: "#212121", marginTop: 8 }}>
            {saved.trackingId || "PENDING â€” provisional code"}
          </Text>
          <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: "#5C5C5C", textAlign: "center" }}>
            {saved.trackingId
              ? "Final label - print/keep with the parcel. Couriers scan the QR or barcode for status updates." +
                (saved.remaining != null && saved.remaining <= 10 ? " ID block running low: renews on next connection." : "")
              : "No ID block reserved yet (first sign-in needs connectivity once). This provisional QR is replaced after sync."}
          </Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <TextField label="Origin (branch)" value={form.origin} onChangeText={setFormField("origin")} error={errors.origin} />
        <Field label="Origin district">
          <ChipSelector options={DISTRICTS} value={form.originDistrict} onChange={setFormField("originDistrict")} />
        </Field>
        <TextField label="Destination (branch)" value={form.destination} onChangeText={setFormField("destination")} error={errors.destination} />
        <Field label="Destination district">
          <ChipSelector options={DISTRICTS} value={form.destinationDistrict} onChange={setFormField("destinationDistrict")} />
        </Field>
      </View>

      <View style={styles.card}>
        <Field label="Service type">
          <ChipSelector options={SERVICE_TYPES} value={form.serviceType} onChange={setFormField("serviceType")} />
        </Field>
        <Field label="Weight band">
          <ChipSelector options={WEIGHT_BANDS} value={form.weightBand} onChange={setFormField("weightBand")} />
        </Field>
        <TextField label="Weight (kg, optional)" value={form.weightKg} onChangeText={setFormField("weightKg")} keyboardType="decimal-pad" placeholder="0.8" />
      </View>

      <View style={styles.card}>
        <TextField label="Sender name" value={form.senderName} onChangeText={setFormField("senderName")} error={errors.senderName} />
        <TextField label="Sender phone" value={form.senderPhone} onChangeText={setFormField("senderPhone")} error={errors.senderPhone} keyboardType="phone-pad" placeholder="+265 88â€¦" />
        <TextField label="Sender email (optional)" value={form.senderEmail} onChangeText={setFormField("senderEmail")} keyboardType="email-address" autoCapitalize="none" />
        <TextField label="Sender address (optional)" value={form.senderAddress} onChangeText={setFormField("senderAddress")} />
      </View>

      <View style={styles.card}>
        <TextField label="Receiver name" value={form.receiverName} onChangeText={setFormField("receiverName")} error={errors.receiverName} />
        <TextField label="Receiver phone" value={form.receiverPhone} onChangeText={setFormField("receiverPhone")} error={errors.receiverPhone} keyboardType="phone-pad" placeholder="+265 99â€¦" />
        <TextField label="Receiver email (optional)" value={form.receiverEmail} onChangeText={setFormField("receiverEmail")} keyboardType="email-address" autoCapitalize="none" />
        <TextField label="Receiver address (optional)" value={form.receiverAddress} onChangeText={setFormField("receiverAddress")} />
        <ConsentRow value={form.notificationConsent} onChange={setFormField("notificationConsent")} />
      </View>

      <PrimaryButton title="Save parcel (offline-safe)" onPress={submit} loading={busy} dark />
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}

