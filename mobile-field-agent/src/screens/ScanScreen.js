import React, { useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { api } from "../services/api";
import { enqueueEvent, syncPending } from "../services/syncEngine";
import { createIdempotencyKey, parseScannedTrackingId } from "../utils/backoff";
import { ChipSelector, COLORS, Field, PrimaryButton, styles, TextField } from "../components/ui";

const EVENT_TYPES = ["DISPATCHED", "IN_TRANSIT", "ARRIVED", "COLLECTED", "RETURNED"];

export default function ScanScreen({ onQueued }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [trackingId, setTrackingId] = useState("");
  const [eventType, setEventType] = useState("IN_TRANSIT");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const lastScanRef = useRef({ value: "", at: 0 });

  const onBarcode = ({ data }) => {
    const now = Date.now();
    if (data === lastScanRef.current.value && now - lastScanRef.current.at < 2500) return; // debounce repeat frames
    lastScanRef.current = { value: data, at: now };
    const parsed = parseScannedTrackingId(data);
    if (parsed) {
      setTrackingId(parsed);
      setNotice(`Scanned: ${parsed}`);
    }
  };

  const submit = async () => {
    const tid = parseScannedTrackingId(trackingId);
    if (!tid) {
      setError("Enter or scan a tracking ID first.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    const event = {
      trackingId: tid,
      eventType,
      location: location || undefined,
      eventTime: new Date().toISOString(),
      idempotencyKey: createIdempotencyKey(),
    };
    try {
      // Offline-first: always persist to the outbox first, then try immediate sync.
      await enqueueEvent(event);
      const result = await syncPending().catch(() => ({ synced: 0, failed: 1, networkError: "offline" }));
      if (result.synced > 0) {
        setNotice(`Status ${eventType} recorded for ${tid}.`);
      } else if (result.networkError) {
        setNotice(`Saved offline — ${eventType} for ${tid} queued for sync.`);
      } else {
        // Server rejected (e.g. invalid transition) — surface the queued error via Queue tab.
        setNotice(`Queued, but the server flagged it. Open the Queue tab for details (${tid} → ${eventType}).`);
      }
      onQueued?.();
    } catch (err) {
      setError(err.message || "Could not queue the status update.");
    } finally {
      setBusy(false);
    }
  };

  const verifyOnline = async () => {
    const tid = parseScannedTrackingId(trackingId);
    if (!tid) return;
    setError("");
    try {
      const promo = await api.get(`/tracking/${tid}/public`);
      setNotice(`Parcel ${promo.trackingId}: ${promo.currentStatus} (${promo.originDistrict} → ${promo.destinationDistrict})`);
    } catch (err) {
      setError(err.message || "Parcel lookup failed (offline?)");
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Text style={styles.title}>Scan parcel</Text>
      <Text style={styles.subtitle}>
        Scan the parcel QR/barcode to attach a lifecycle event. Works offline — events queue safely.
      </Text>

      {!permission?.granted ? (
        <View style={styles.card}>
          <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13, color: COLORS.textSecondary }}>
            Camera permission is needed for scanning. You can also type the tracking ID manually (useful in simulators).
          </Text>
          <PrimaryButton title="Allow camera" onPress={requestPermission} ghost />
        </View>
      ) : (
        <View style={{ borderRadius: 12, overflow: "hidden", height: 260 }}>
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "ean13"] }}
            onBarcodeScanned={onBarcode}
          />
        </View>
      )}

      {notice ? <View style={styles.bannerOk}><Text style={styles.bannerText}>{notice}</Text></View> : null}
      {error ? <View style={styles.bannerError}><Text style={styles.bannerText}>{error}</Text></View> : null}

      <View style={styles.card}>
        <TextField
          label="Tracking ID"
          value={trackingId}
          onChangeText={setTrackingId}
          placeholder="MW-MPS-2026-000001"
          autoCapitalize="characters"
          error={error && !trackingId ? error : undefined}
        />
        <Field label="New status">
          <ChipSelector options={EVENT_TYPES} value={eventType} onChange={setEventType} />
        </Field>
        <TextField label="Location (optional)" value={location} onChangeText={setLocation} placeholder="Mzuzu Hub" />
        <PrimaryButton title={`Record ${eventType.replaceAll("_", " ")}`} onPress={submit} loading={busy} dark />
        <PrimaryButton title="Check status (online)" onPress={verifyOnline} ghost />
      </View>
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}
