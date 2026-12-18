import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from "react-native";
import { listAllQueued } from "../db/database";
import { syncPending } from "../services/syncEngine";
import { COLORS, FONTS, PrimaryButton, styles } from "../components/ui";

function when(ts) {
  if (!ts) return "ready now";
  const d = new Date(ts);
  const diffMs = d.getTime() - Date.now();
  if (diffMs <= 0) return `retrying now (${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})`;
  const mins = Math.max(1, Math.round(diffMs / 60000));
  return mins < 60 ? `in ~${mins} min` : `at ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

export default function QueueScreen({ refreshSignal }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState("ok"); // ok | error
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await listAllQueued(100));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  const syncNow = async () => {
    setBusy(true);
    setNotice("");
    try {
      const result = await syncPending();
      if (result.networkError) {
        setNoticeTone("error");
        setNotice(`Sync failed - still offline or server unavailable: ${result.networkError}. Items kept safely and will retry with backoff.`);
      } else if (result.failed > 0) {
        setNoticeTone("warn");
        setNotice(`Sync finished: ${result.synced} synced, ${result.failed} still queued (will retry). Failed items below show the reason.`);
      } else {
        setNoticeTone("ok");
        setNotice(`Sync complete: ${result.synced} synced, nothing left in the queue.`);
      }
    } catch (err) {
      setNoticeTone("error");
      setNotice(err.message || "Sync failed.");
    } finally {
      setBusy(false);
      await load();
    }
  };

  const failedCount = items.filter((item) => item.last_error).length;
  const bannerStyle = noticeTone === "error" ? styles.bannerError : noticeTone === "warn" ? styles.bannerWarn : styles.bannerOk;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    >
      <Text style={styles.title}>Offline queue</Text>
      <Text style={styles.subtitle}>
        Captures and status events waiting to sync. Idempotency keys guarantee no duplicates on retry.
      </Text>
      {notice ? (
        <View style={bannerStyle} accessibilityLiveRegion="polite">
          <Text style={styles.bannerText}>{notice}</Text>
        </View>
      ) : null}
      <PrimaryButton title="Sync now" onPress={syncNow} loading={busy} dark />

      {loading ? (
        <View style={[styles.card, { alignItems: "center", gap: 10, paddingVertical: 28 }]}>
          <ActivityIndicator color={COLORS.primaryDark} />
          <Text style={{ fontFamily: FONTS.medium, fontSize: 14, color: COLORS.textSecondary }}>Loading queue...</Text>
        </View>
      ) : (
        <>
          <Text style={{ fontFamily: FONTS.semiBold, fontSize: 14, color: COLORS.ink }}>
            {items.length} waiting{failedCount > 0 ? ` · ${failedCount} need attention` : ""}
          </Text>
          {items.map((item) => (
            <View key={item.id} style={[styles.card, item.last_error ? { borderColor: COLORS.primaryDark } : null]}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <Text style={{ flex: 1, fontFamily: FONTS.bold, fontWeight: "700", fontSize: 15, color: "#212121" }}>
                  {item.type === "parcel.create" ? "New parcel" : `Status - ${item.payload?.eventType || ""}`}
                </Text>
                <View style={[styles.badge, item.last_error ? { backgroundColor: COLORS.primaryDark } : null]}>
                  <Text style={[styles.badgeText, item.last_error ? { color: COLORS.white } : null]}>
                    {item.last_error ? "Failed - retrying" : `${item.attempts} attempts`}
                  </Text>
                </View>
              </View>
              <Text style={{ fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19, color: "#424242" }}>
                {item.type === "parcel.create"
                  ? `${item.payload?.originDistrict || ""} > ${item.payload?.destinationDistrict || ""} · ${item.payload?.receiverName || ""}`
                  : `${item.payload?.trackingId || ""} · ${item.payload?.location || ""}`}
              </Text>
              <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.gray600 }}>
                Next retry: {when(item.next_retry_at)}
              </Text>
              {item.last_error ? (
                <Text style={{ fontFamily: FONTS.semiBold, fontSize: 13, lineHeight: 18, color: COLORS.primaryDark }}>
                  {item.last_error}
                </Text>
              ) : null}
            </View>
          ))}

          {!items.length ? (
            <View style={styles.bannerOk}>
              <Text style={styles.bannerText}>Queue is empty - everything captured has synced.</Text>
            </View>
          ) : null}
        </>
      )}
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}
