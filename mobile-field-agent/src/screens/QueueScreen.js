import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { listAllQueued } from "../db/database";
import { syncPending } from "../services/syncEngine";
import { PrimaryButton, styles } from "../components/ui";

function when(ts) {
  if (!ts) return "ready now";
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function QueueScreen({ refreshSignal }) {
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await listAllQueued(100));
    } catch {
      setItems([]);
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
      if (result.networkError) setNotice(`Still offline/server error: ${result.networkError} — items kept with backoff.`);
      else setNotice(`Sync complete: ${result.synced} synced, ${result.failed} still queued (will retry).`);
    } catch (err) {
      setNotice(err.message || "Sync failed.");
    } finally {
      setBusy(false);
      await load();
    }
  };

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
      {notice ? <View style={styles.bannerOk}><Text style={styles.bannerText}>{notice}</Text></View> : null}
      <PrimaryButton title="Sync now" onPress={syncNow} loading={busy} dark />

      {items.map((item) => (
        <View key={item.id} style={styles.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontFamily: "Inter_700Bold", fontWeight: "700", color: "#212121" }}>
              {item.type === "parcel.create" ? "New parcel" : `Status → ${item.payload?.eventType || ""}`}
            </Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{item.attempts} attempts</Text>
            </View>
          </View>
          <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: "#5C5C5C" }}>
            {item.type === "parcel.create"
              ? `${item.payload?.originDistrict || ""} → ${item.payload?.destinationDistrict || ""} · ${item.payload?.receiverName || ""}`
              : `${item.payload?.trackingId || ""} · ${item.payload?.location || ""}`}
          </Text>
          <Text style={{ fontFamily: "Inter_400Regular", fontSize: 11, color: "#9E9E9E" }}>
            Next retry: {when(item.next_retry_at)} · Key {String(item.idempotency_key).slice(0, 8)}…
          </Text>
          {item.last_error ? <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: "#C40002" }}>{item.last_error}</Text> : null}
        </View>
      ))}

      {!items.length ? (
        <View style={styles.card}>
          <Text style={{ fontFamily: "Inter_400Regular", color: "#5C5C5C" }}>Queue is empty — everything captured has synced. 🎉</Text>
        </View>
      ) : null}
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}
