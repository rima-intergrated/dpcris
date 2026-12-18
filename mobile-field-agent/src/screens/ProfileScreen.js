import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { getIdBlockStatus } from "../db/database";
import { getOrCreateDeviceId, getStoredAgent } from "../services/api";
import { COLORS, FONTS, PrimaryButton, styles } from "../components/ui";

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

/**
 * Read-only identity view for the signed-in field agent. User administration
 * deliberately does not live in this app: accounts are managed by the
 * operator admin in the web Command Centre ("My Team").
 * Sign-out lives here (full-width, confirmed) instead of a tiny header tap.
 */
export default function ProfileScreen({ onSignOut }) {
  const [agent, setAgent] = useState(null);
  const [deviceId, setDeviceId] = useState("");
  const [block, setBlock] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setAgent(await getStoredAgent().catch(() => null));
      setDeviceId(await getOrCreateDeviceId().catch(() => ""));
      setBlock(await getIdBlockStatus().catch(() => null));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const confirmSignOut = () => {
    Alert.alert(
      "Sign out?",
      "Anything still in the offline queue will stay on this device until this account signs in again and syncs. Make sure captures you care about have synced, or sign back in before handing over the phone.",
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
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => { setRefreshing(true); await refresh(); setRefreshing(false); }}
        />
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

      {onSignOut ? (
        <View style={{ marginTop: 12 }}>
          <PrimaryButton title="Sign out" onPress={confirmSignOut} ghost />
        </View>
      ) : null}
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}
