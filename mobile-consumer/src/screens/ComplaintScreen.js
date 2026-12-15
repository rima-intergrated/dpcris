import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { api, uploadEvidence } from "../services/api";
import { ChipSelector, COLORS, Field, PrimaryButton, styles, TextField } from "../components/ui";

const CATEGORIES = ["DELAY", "LOSS", "DAMAGE", "OVERCHARGE", "MISCONDUCT", "OTHER"];

export default function ComplaintScreen({ user, initialTrackingId }) {
  const [trackingId, setTrackingId] = useState("");
  const [category, setCategory] = useState("DELAY");
  const [description, setDescription] = useState("");
  const [complainantName, setComplainantName] = useState(user?.fullName || "");
  const [complainantPhone, setComplainantPhone] = useState(user?.phone || "");
  const [photo, setPhoto] = useState(null); // ImagePicker asset
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [created, setCreated] = useState(null);
  const [mine, setMine] = useState([]);

  useEffect(() => {
    if (initialTrackingId) setTrackingId(initialTrackingId);
  }, [initialTrackingId]);

  const loadMine = useCallback(async () => {
    try {
      const data = await api.get("/complaints/mine?limit=20");
      setMine(data.data || []);
    } catch {
      setMine([]);
    }
  }, []);

  useEffect(() => {
    loadMine();
  }, [loadMine]);

  const pickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError("Photo permission is required to attach evidence. You can still lodge without a photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (!result.canceled && result.assets?.[0]) {
      setPhoto(result.assets[0]);
    }
  };

  const submit = async () => {
    if (!description.trim()) {
      setError("Please describe the problem.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await api.post("/complaints", {
        trackingId: trackingId.trim() || undefined,
        complainantName,
        complainantPhone,
        category,
        description: description.trim(),
      });
      const complaint = data.complaint;
      setCreated(complaint);
      if (photo) {
        await uploadEvidence(complaint._id, photo);
        setNotice(`Complaint ${complaint.referenceNo} lodged with photo evidence. MACRA/officer updates will appear here.`);
      } else {
        setNotice(`Complaint ${complaint.referenceNo} lodged. Reference saved below.`);
      }
      setPhoto(null);
      setDescription("");
      await loadMine();
    } catch (err) {
      setError(err.message || "Could not lodge the complaint.");
    } finally {
      setBusy(false);
    }
  };

  const rate = async (complaintId, stars) => {
    try {
      await api.post(`/complaints/${complaintId}/rating`, { rating: stars });
      await loadMine();
    } catch (err) {
      setError(err.message || "Rating failed.");
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Text style={styles.title}>Complaints</Text>
      <Text style={styles.subtitle}>
        Lodge a formal complaint with photo/document evidence. You'll receive a reference number immediately.
      </Text>

      {error ? <View style={styles.bannerError}><Text style={styles.bannerText}>{error}</Text></View> : null}
      {notice ? <View style={styles.bannerOk}><Text style={styles.bannerText}>{notice}</Text></View> : null}

      <View style={styles.card}>
        <TextField label="Tracking ID (optional)" value={trackingId} onChangeText={setTrackingId} autoCapitalize="characters" placeholder="MW-MPS-2026-â€¦" />
        <Field label="Category">
          <ChipSelector options={CATEGORIES} value={category} onChange={setCategory} />
        </Field>
        <TextField
          label="What happened?"
          value={description}
          onChangeText={setDescription}
          placeholder="e.g. Parcel due Tuesday, still not arrived in Blantyre on Fridayâ€¦"
          multiline
        />
        <TextField label="Your name" value={complainantName} onChangeText={setComplainantName} />
        <TextField label="Your phone" value={complainantPhone} onChangeText={setComplainantPhone} keyboardType="phone-pad" />
        <PrimaryButton title={photo ? `Photo attached: ${photo.fileName || "image"}` : "Attach photo evidence (optional)"} onPress={pickPhoto} ghost />
        <PrimaryButton title="Lodge complaint" onPress={submit} loading={busy} dark />
        {created ? (
          <Text style={{ fontFamily: "Inter_700Bold", fontSize: 13, fontWeight: "700", color: COLORS.ink }}>
            Reference: {created.referenceNo}
          </Text>
        ) : null}
      </View>

      <Text style={[styles.title, { fontFamily: "Inter_400Regular", fontSize: 16 }]}>My complaints</Text>
      {mine.map((complaintRow) => (
        <View key={complaintRow._id} style={styles.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontFamily: "Inter_800ExtraBold", fontWeight: "800", color: COLORS.ink }}>{complaintRow.referenceNo}</Text>
            <View style={styles.badge}><Text style={styles.badgeText}>{String(complaintRow.status).replaceAll("_", " ")}</Text></View>
          </View>
          <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: COLORS.textSecondary }}>
            {String(complaintRow.category).replaceAll("_", " ")} Â· {new Date(complaintRow.createdAt).toLocaleDateString()}
            {complaintRow.operatorId?.code ? ` Â· ${complaintRow.operatorId.code}` : ""}
          </Text>
          <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13 }}>{complaintRow.description}</Text>
          {complaintRow.resolutionNotes ? <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: COLORS.ink }}>Outcome: {complaintRow.resolutionNotes}</Text> : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
            <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: COLORS.textSecondary }}>Rate handling:</Text>
            {[1, 2, 3, 4, 5].map((starValue) => (
              <Pressable key={starValue} onPress={() => rate(complaintRow._id, starValue)} hitSlop={6}>
                <Text style={{ fontFamily: "Inter_400Regular", fontSize: 20, color: starValue <= (complaintRow.rating || 0) ? COLORS.primary : "#CFCFCF" }}>â˜…</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      {!mine.length ? (
        <View style={styles.card}><Text style={{ fontFamily: "Inter_400Regular", color: COLORS.textSecondary }}>No complaints yet. Use your account phone so they appear here.</Text></View>
      ) : null}
      <View style={{ height: 16 }} />
    </ScrollView>
  );
}

