import React, { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { api } from "../services/api";
import { COLORS, styles } from "../components/ui";

function badgeTone(status) {
  switch (status) {
    case "COLLECTED": return COLORS.ink;
    case "ARRIVED": return COLORS.ink;
    case "IN_TRANSIT": return "rgba(254,0,2,0.55)";
    case "DELAYED": return COLORS.primaryDark;
    default: return COLORS.ink;
  }
}

export default function ParcelsScreen() {
  const [items, setItems] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(async (pageNum = 1) => {
    setError("");
    try {
      const data = await api.get(`/parcels?page=${pageNum}&limit=20`);
      setItems((prev) => (pageNum === 1 ? data.data || [] : [...prev, ...(data.data || [])]));
      setPage(pageNum);
    } catch (err) {
      setError(err.message || "Could not load parcels (offline?). Queued items remain safe in the Queue tab.");
    }
  }, []);

  useEffect(() => {
    load(1);
  }, [load]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => { setRefreshing(true); await load(1); setRefreshing(false); }}
        />
      }
    >
      <Text style={styles.title}>My parcels</Text>
      <Text style={styles.subtitle}>Synced parcels for your operator tenant. Pull to refresh.</Text>
      {error ? <View style={styles.bannerError}><Text style={styles.bannerText}>{error}</Text></View> : null}

      {items.map((parcelRow) => (
        <View key={parcelRow._id} style={styles.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontFamily: "Inter_800ExtraBold", fontWeight: "800", color: COLORS.ink }}>{parcelRow.trackingId}</Text>
            <View style={[styles.badge, { backgroundColor: "#F1F1F1" }]}>
              <Text style={[styles.badgeText, { color: badgeTone(parcelRow.currentStatus) }]}>
                {String(parcelRow.currentStatus).replaceAll("_", " ")}
              </Text>
            </View>
          </View>
          <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13, color: COLORS.textSecondary }}>
            {parcelRow.originDistrict} â†’ {parcelRow.destinationDistrict} Â· {String(parcelRow.serviceType).replaceAll("_", " ")} Â· SLA {String(parcelRow.slaStatus).replaceAll("_", " ")}
          </Text>
          <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: "#9E9E9E" }}>
            {new Date(parcelRow.createdAt).toLocaleString()} Â· {parcelRow.receiverName} Â· MWK {parcelRow.appliedTariffMwk}
          </Text>
        </View>
      ))}

      {!items.length && !error ? (
        <View style={styles.card}><Text style={{ fontFamily: "Inter_400Regular", color: COLORS.textSecondary }}>No synced parcels yet â€” capture one above.</Text></View>
      ) : null}

      {items.length >= 20 ? (
        <Pressable onPress={() => load(page + 1)} style={[styles.btn, styles.btnGhost]}>
          <Text style={styles.btnGhostText}>Load more</Text>
        </Pressable>
      ) : null}
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}

