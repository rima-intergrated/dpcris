import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { getIdBlockStatus } from "../db/database";
import { getOrCreateDeviceId, getStoredAgent } from "../services/api";
import { COLORS, styles } from "../components/ui";

function DetailRow({ label, value }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 11, color: COLORS.textSecondary, textTransform: "uppercase" }}>{label}</Text>
      <Text style={{ fontFamily: "Inter_700Bold", fontSize: 15, color: COLORS.ink, marginTop: 2 }}>{value || "-"}</Text>
    </View>
  );
}

/**
 * Read-only identity view for the signed-in field agent. User administration
 * deliberately does not live in this app: accounts are managed by the
 * operator admin in the web Command Centre ("My Team").
 */
export default function ProfileScreen() {
  const [agent, setAgent] = useState(null);
  const [deviceId, setDeviceId] = useState("");
  const [block, setBlock] = useState(null);

  const refresh = useCallback(async () => {
    setAgent(await getStoredAgent().catch(() => null));
    setDeviceId(await getOrCreateDeviceId().catch(() => ""));
    setBlock(await getIdBlockStatus().catch(() => null));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Text style={styles.title}>My profile</Text>
      <Text style={styles.subtitle}>
        Your organisation is bound to your login. If your access changes, your operator admin updates it in the
        Command Centre — suspended accounts are blocked at next sign-in and on sync.
      </Text>

      <View style={[styles.card, { marginTop: 16 }]}>
        <DetailRow label="Name" value={agent?.fullName} />
        <DetailRow label="Email" value={agent?.email} />
        <DetailRow label="Staff code" value={agent?.staffCode} />
        <DetailRow label="Role" value={agent?.role ? agent.role.replaceAll("_", " ") : null} />
        <DetailRow label="This device" value={deviceId} />
      </View>

      <View style={[styles.card, { marginTop: 12 }]}>
        <DetailRow
          label="Tracking ID block"
          value={
            block
              ? `${block.operator_code} ${block.year} · #${block.next_sequence}-${block.end_sequence} (${block.remaining} left)`
              : "None reserved yet — connect once to reserve your first block"
          }
        />
        <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: COLORS.textSecondary, lineHeight: 17 }}>
          Parcels captured offline use the next number in this block, so the printed QR/barcode label is final
          from the moment you capture — nothing is reprinted after sync.
        </Text>
      </View>
    </ScrollView>
  );
}
