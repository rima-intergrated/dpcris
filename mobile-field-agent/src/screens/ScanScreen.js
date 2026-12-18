import React, { useRef, useState } from "react";
import { Linking, Pressable, ScrollView, Text, Vibration, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { api } from "../services/api";
import { enqueueEvent, syncPending } from "../services/syncEngine";
import { createIdempotencyKey, parseScannedTrackingId } from "../utils/backoff";
import { ChipSelector, COLORS, Field, FONTS, PrimaryButton, styles, TextField } from "../components/ui";

const EVENT_TYPES = ["DISPATCHED", "IN_TRANSIT", "ARRIVED", "COLLECTED", "RETURNED"];

export default function ScanScreen({ onQueued, active = true }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [trackingId, setTrackingId] = useState("");
  const [eventType, setEventType] = useState("IN_TRANSIT");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState("ok"); // ok | warn | error
  const [error, setError] = useState("");
  const [torch, setTorch] = useState(false);
  const lastScanRef = useRef({ value: "", at: 0 });

  const onBarcode = ({ data }) => {
    const now = Date.now();
    if (data === lastScanRef.current.value && now - lastScanRef.current.at < 2500) return; // debounce repeat frames
    lastScanRef.current = { value: data, at: now };
    const parsed = parseScannedTrackingId(data);
    if (parsed) {
      Vibration.vibrate(60);
      setTrackingId(parsed);
      setNoticeTone("ok");
      setNotice(`Scanned: ${parsed} - choose the new status below, then tap Record.`);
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
        setNoticeTone("ok");
        setNotice(`Status ${eventType.replaceAll("_", " ")} recorded for ${tid}. Scan the next parcel.`);
      } else if (result.networkError) {
        setNoticeTone("ok");
        setNotice(`Saved offline - ${eventType.replaceAll("_", " ")} for ${tid} queued for sync. Scan the next parcel.`);
      } else {
        // Server rejected (e.g. invalid transition) - surface the queued error via Queue tab.
        setNoticeTone("warn");
        setNotice(`Queued, but the server flagged it. Open the Queue tab for details (${tid} > ${eventType.replaceAll("_", " ")}).`);
      }
      // Clear so tapping Record again cannot queue a duplicate event.
      setTrackingId("");
      setLocation("");
      lastScanRef.current = { value: "", at: 0 };
      onQueued?.();
    } catch (err) {
      setError(err.message || "Could not queue the status update.");
    } finally {
      setBusy(false);
    }
  };

  const verifyOnline = async () => {
    const tid = parseScannedTrackingId(trackingId);
    if (!tid) {
      setError("Enter or scan a tracking ID first.");
      return;
    }
    setError("");
    try {
      const promo = await api.get(`/tracking/${tid}/public`);
      setNoticeTone("ok");
      setNotice(`Parcel ${promo.trackingId}: ${promo.currentStatus} (${promo.originDistrict} > ${promo.destinationDistrict})`);
    } catch (err) {
      setError(err.message || "Parcel lookup failed (offline?)");
    }
  };

  const bannerStyle = noticeTone === "warn" ? styles.bannerWarn : styles.bannerOk;
  const canAskAgain = permission?.canAskAgain !== false;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Scan parcel</Text>
      <Text style={styles.subtitle}>
        Scan the parcel QR/barcode to attach a lifecycle event. Works offline - events queue safely.
      </Text>

      {!permission?.granted ? (
        <View style={styles.card}>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: COLORS.textSecondary }}>
            Camera permission is needed for scanning. You can also type the tracking ID manually below
            (useful in simulators).
          </Text>
          {canAskAgain ? (
            <PrimaryButton title="Allow camera" onPress={requestPermission} ghost />
          ) : (
            <PrimaryButton
              title="Open phone Settings"
              onPress={() => Linking.openSettings().catch(() => {})}
              ghost
            />
          )}
          {!canAskAgain ? (
            <Text style={{ fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.textSecondary }}>
              Camera access was blocked. Open Settings &gt; Apps &gt; DPCRIS Field Agent &gt; Permissions and allow Camera,
              then return here.
            </Text>
          ) : null}
        </View>
      ) : active ? (
        <View>
          <View style={{ borderRadius: 14, overflow: "hidden", height: 320, backgroundColor: COLORS.ink }}>
            <CameraView
              style={{ flex: 1 }}
              barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "ean13"] }}
              onBarcodeScanned={onBarcode}
              enableTorch={torch}
            />
            {/* Aiming frame */}
            <View pointerEvents="none" style={{ position: "absolute", top: "22%", left: "16%", right: "16%", height: "42%", borderWidth: 3, borderColor: COLORS.white, borderRadius: 12 }} />
            <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 12, alignItems: "center" }}>
              <View style={{ backgroundColor: "rgba(33,33,33,0.85)", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }}>
                <Text style={{ fontFamily: FONTS.semiBold, color: COLORS.white, fontSize: 13 }}>
                  {trackingId ? `Scanned: ${trackingId}` : "Point at the QR/barcode on the parcel label"}
                </Text>
              </View>
            </View>
          </View>
          <Pressable
            onPress={() => setTorch((on) => !on)}
            accessibilityRole="switch"
            accessibilityLabel="Camera torch"
            accessibilityState={{ checked: torch }}
            style={({ pressed }) => ({
              alignSelf: "flex-start",
              marginTop: 10,
              minHeight: 44,
              justifyContent: "center",
              borderRadius: 999,
              borderWidth: 1.5,
              borderColor: COLORS.borderStrong,
              backgroundColor: torch ? COLORS.primaryDark : COLORS.white,
              paddingHorizontal: 16,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <Text style={{ fontFamily: FONTS.semiBold, fontSize: 14, color: torch ? COLORS.white : COLORS.ink }}>
              Torch {torch ? "on" : "off"}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: COLORS.textSecondary }}>
            Camera is paused while you are on another tab. Open Scan to continue scanning - you can still type a tracking ID below.
          </Text>
        </View>
      )}

      {notice ? (
        <View style={bannerStyle} accessibilityLiveRegion="polite">
          <Text style={styles.bannerText}>{notice}</Text>
        </View>
      ) : null}
      {error ? (
        <View style={styles.bannerError} accessibilityLiveRegion="assertive">
          <Text style={styles.bannerText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <TextField
          label="Tracking ID"
          value={trackingId}
          onChangeText={setTrackingId}
          placeholder="MW-MPS-2026-000001"
          autoCapitalize="characters"
          required
        />
        <Field label="New status">
          <ChipSelector options={EVENT_TYPES} value={eventType} onChange={setEventType} />
        </Field>
        <TextField label="Location (optional)" value={location} onChangeText={setLocation} placeholder="Mzuzu Hub" autoCapitalize="words" />
        <PrimaryButton title={`Record ${eventType.replaceAll("_", " ")}`} onPress={submit} loading={busy} dark />
        <PrimaryButton title="Check status (online)" onPress={verifyOnline} ghost />
      </View>
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}
