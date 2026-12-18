import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { api } from "../services/api";
import { COLORS, FONTS, styles } from "../components/ui";

// Semantic status tints (same hues as the web badges): green = arrived/
// collected, amber = in transit, blue = dispatched, red = returned/delayed.
function badgeTone(status) {
  switch (status) {
    case "COLLECTED":
    case "ARRIVED":
      return { backgroundColor: "#E6F4EA", color: "#137333" };
    case "IN_TRANSIT":
      return { backgroundColor: "#FEF3C7", color: "#92400E" };
    case "DISPATCHED":
      return { backgroundColor: "#E8F0FE", color: "#1A56DB" };
    case "RETURNED":
    case "DELAYED":
      return { backgroundColor: "#FDECEC", color: "#B3261E" };
    default:
      return { backgroundColor: COLORS.surface, color: COLORS.ink };
  }
}

function slaColor(slaStatus) {
  switch (slaStatus) {
    case "ON_TIME": return "#137333";
    case "AT_RISK": return "#92400E";
    case "DELAYED": return "#B3261E";
    default: return COLORS.textSecondary;
  }
}

export default function ParcelsScreen() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const loadingRef = useRef(false);

  const load = useCallback(async (pageNum = 1) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    if (pageNum > 1) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const data = await api.get(`/parcels?page=${pageNum}&limit=20`);
      setItems((prev) => (pageNum === 1 ? data.data || [] : [...prev, ...(data.data || [])]));
      setPage(pageNum);
    } catch (err) {
      setError(err.message || "Could not load parcels (offline?). Queued items remain safe in the Queue tab.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    load(1);
  }, [load]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => { setRefreshing(true); await load(1); setRefreshing(false); }}
        />
      }
    >
      <Text style={styles.title}>My parcels</Text>
      <Text style={styles.subtitle}>Synced parcels for your operator tenant. Pull to refresh.</Text>
      {error ? (
        <View style={styles.bannerError} accessibilityLiveRegion="assertive">
          <Text style={styles.bannerText}>{error}</Text>
        </View>
      ) : null}

      {loading && !items.length ? (
        <View style={[styles.card, { alignItems: "center", gap: 10, paddingVertical: 28 }]}>
          <ActivityIndicator color={COLORS.primaryDark} />
          <Text style={{ fontFamily: FONTS.medium, fontSize: 14, color: COLORS.textSecondary }}>Loading parcels...</Text>
        </View>
      ) : null}

      {items.map((parcelRow) => (
        <View key={parcelRow._id} style={styles.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={{ flexShrink: 1, fontFamily: FONTS.extraBold, fontWeight: "800", fontSize: 15, color: COLORS.ink }}>{parcelRow.trackingId}</Text>
            <View style={[styles.badge, { backgroundColor: badgeTone(parcelRow.currentStatus).backgroundColor }]}>
              <Text style={[styles.badgeText, { color: badgeTone(parcelRow.currentStatus).color }]}>
                {String(parcelRow.currentStatus).replaceAll("_", " ")}
              </Text>
            </View>
          </View>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19, color: COLORS.textSecondary }}>
            {parcelRow.originDistrict} &gt; {parcelRow.destinationDistrict} · {String(parcelRow.serviceType).replaceAll("_", " ")} · SLA{" "}
            <Text style={{ fontFamily: FONTS.semiBold, color: slaColor(parcelRow.slaStatus) }}>
              {String(parcelRow.slaStatus).replaceAll("_", " ")}
            </Text>
          </Text>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.gray600 }}>
            {new Date(parcelRow.createdAt).toLocaleString()} · {parcelRow.receiverName} · MWK {parcelRow.appliedTariffMwk}
          </Text>
        </View>
      ))}

      {!loading && !items.length && !error ? (
        <View style={styles.bannerOk}>
          <Text style={styles.bannerText}>No synced parcels yet - capture one in the Capture tab. Offline captures appear here after they sync.</Text>
        </View>
      ) : null}

      {items.length >= 20 ? (
        <Pressable
          onPress={() => load(page + 1)}
          disabled={loadingMore}
          accessibilityRole="button"
          accessibilityLabel={loadingMore ? "Loading more parcels" : "Load more parcels"}
          accessibilityState={{ disabled: loadingMore, busy: loadingMore }}
          android_ripple={{ color: "rgba(33,33,33,0.08)" }}
          style={({ pressed }) => [styles.btn, styles.btnGhost, pressed && { opacity: 0.85 }, loadingMore && { opacity: 0.6 }]}
        >
          {loadingMore ? <ActivityIndicator color={COLORS.ink} /> : null}
          <Text style={styles.btnGhostText}>{loadingMore ? "Loading..." : "Load more"}</Text>
        </Pressable>
      ) : null}
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}
