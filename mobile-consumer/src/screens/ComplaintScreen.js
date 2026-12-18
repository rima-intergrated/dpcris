import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { api, uploadEvidence } from "../services/api";
import { ChipSelector, COLORS, Field, FONTS, PrimaryButton, StatusBadge, styles, TextField } from "../components/ui";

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
  const [evidenceFailed, setEvidenceFailed] = useState(false);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [mine, setMine] = useState([]);
  const [loadingMine, setLoadingMine] = useState(false);
  const [mineError, setMineError] = useState("");
  const [ratingBusyId, setRatingBusyId] = useState("");

  useEffect(() => {
    if (initialTrackingId) setTrackingId(initialTrackingId);
  }, [initialTrackingId]);

  const loadMine = useCallback(async () => {
    setLoadingMine(true);
    try {
      const data = await api.get("/complaints/mine?limit=20");
      setMine(data.data || []);
      setMineError("");
    } catch (err) {
      // Keep whatever was loaded; never pretend "no complaints" on failure.
      setMineError(err.message || "Could not load your complaints. Check your connection and pull again.");
    } finally {
      setLoadingMine(false);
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
      setEvidenceFailed(false);
    }
  };

  const retryEvidenceUpload = async () => {
    if (!created || !photo) return;
    setEvidenceBusy(true);
    setError("");
    try {
      await uploadEvidence(created._id, photo);
      setEvidenceFailed(false);
      setPhoto(null);
      setNotice(`Photo evidence added to complaint ${created.referenceNo}.`);
      await loadMine();
    } catch (err) {
      setError(err.message || "Evidence upload still failing - the complaint itself is saved.");
    } finally {
      setEvidenceBusy(false);
    }
  };

  const submit = async () => {
    if (!description.trim()) {
      setError("Please describe what happened before submitting.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");

    // Step 1: create the complaint. Step 2 (separate): upload evidence.
    // Keeping them separate prevents a failed upload from tempting a
    // resubmit that would file a duplicate complaint.
    let complaint;
    try {
      const data = await api.post("/complaints", {
        trackingId: trackingId.trim() || undefined,
        complainantName,
        complainantPhone,
        category,
        description: description.trim(),
      });
      complaint = data.complaint;
      setCreated(complaint);
    } catch (err) {
      setError(err.message || "Could not lodge the complaint.");
      setBusy(false);
      return;
    }

    if (photo) {
      try {
        await uploadEvidence(complaint._id, photo);
        setEvidenceFailed(false);
        setPhoto(null);
        setNotice(`Complaint ${complaint.referenceNo} lodged with photo evidence. MACRA/officer updates will appear here.`);
      } catch {
        setEvidenceFailed(true);
        setNotice(`Complaint ${complaint.referenceNo} is saved. The photo did not upload - use "Retry photo upload" below (it will not be sent twice).`);
        await loadMine();
        setBusy(false);
        return;
      }
    } else {
      setNotice(`Complaint ${complaint.referenceNo} lodged. Reference saved below.`);
    }
    setDescription("");
    await loadMine();
    setBusy(false);
  };

  const rate = async (complaintId, stars) => {
    if (ratingBusyId) return;
    setRatingBusyId(complaintId);
    setError("");
    try {
      await api.post(`/complaints/${complaintId}/rating`, { rating: stars });
      await loadMine();
    } catch (err) {
      setError(err.message || "Rating failed.");
    } finally {
      setRatingBusyId("");
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Complaints</Text>
      <Text style={styles.subtitle}>
        Lodge a formal complaint with photo/document evidence. You'll receive a reference number immediately.
      </Text>

      {error ? (
        <View style={styles.bannerError} accessibilityLiveRegion="assertive"><Text style={styles.bannerText}>{error}</Text></View>
      ) : null}
      {notice ? (
        <View style={styles.bannerOk} accessibilityLiveRegion="polite"><Text style={styles.bannerText}>{notice}</Text></View>
      ) : null}

      <View style={styles.card}>
        <TextField label="Tracking ID (optional)" value={trackingId} onChangeText={setTrackingId} autoCapitalize="characters" placeholder="MW-MPS-2026-…" />
        <Field label="Category">
          <ChipSelector options={CATEGORIES} value={category} onChange={setCategory} />
        </Field>
        <TextField
          label="What happened?"
          value={description}
          onChangeText={setDescription}
          placeholder="e.g. Parcel due Tuesday, still not arrived in Blantyre on Friday…"
          multiline
          required
        />
        <TextField label="Your name" value={complainantName} onChangeText={setComplainantName} autoCapitalize="words" required />
        <TextField label="Your phone" value={complainantPhone} onChangeText={setComplainantPhone} keyboardType="phone-pad" required />
        <PrimaryButton title={photo ? `Photo attached: ${photo.fileName || "image"}` : "Attach photo evidence (optional)"} onPress={pickPhoto} ghost />
        <PrimaryButton title="Lodge complaint" onPress={submit} loading={busy} dark />
        {created ? (
          <Text style={{ fontFamily: FONTS.bold, fontSize: 14, fontWeight: "700", color: COLORS.ink }} accessibilityLiveRegion="polite">
            Reference: {created.referenceNo}
          </Text>
        ) : null}
        {created && evidenceFailed && photo ? (
          <PrimaryButton title={evidenceBusy ? "Uploading photo…" : "Retry photo upload"} onPress={retryEvidenceUpload} loading={evidenceBusy} ghost />
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>My complaints</Text>
      {mineError ? (
        <View style={styles.bannerError} accessibilityLiveRegion="polite">
          <Text style={styles.bannerText}>{mineError}</Text>
        </View>
      ) : null}
      {loadingMine && !mine.length ? (
        <View style={[styles.card, { alignItems: "center", gap: 10, paddingVertical: 24 }]}>
          <ActivityIndicator color={COLORS.primaryDark} />
          <Text style={{ fontFamily: FONTS.medium, fontSize: 14, color: COLORS.textSecondary }}>Loading your complaints...</Text>
        </View>
      ) : null}
      {mine.map((complaintRow) => (
        <View key={complaintRow._id} style={styles.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={{ fontFamily: FONTS.extraBold, fontWeight: "800", color: COLORS.ink, flexShrink: 1 }}>{complaintRow.referenceNo}</Text>
            <StatusBadge status={complaintRow.status} />
          </View>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textSecondary }}>
            {String(complaintRow.category).replaceAll("_", " ")} · {new Date(complaintRow.createdAt).toLocaleDateString()}
            {complaintRow.operatorId?.code ? ` · ${complaintRow.operatorId.code}` : ""}
          </Text>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19 }}>{complaintRow.description}</Text>
          {complaintRow.resolutionNotes ? (
            <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.ink }}>Outcome: {complaintRow.resolutionNotes}</Text>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2, marginTop: 4 }}>
            <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textSecondary, marginRight: 4 }}>Rate handling:</Text>
            {[1, 2, 3, 4, 5].map((starValue) => (
              <Pressable
                key={starValue}
                onPress={() => rate(complaintRow._id, starValue)}
                disabled={ratingBusyId === complaintRow._id}
                accessibilityRole="button"
                accessibilityLabel={`Rate handling ${starValue} star${starValue === 1 ? "" : "s"}`}
                hitSlop={4}
                style={{ minWidth: 40, minHeight: 44, alignItems: "center", justifyContent: "center" }}
              >
                <Text style={{ fontFamily: FONTS.regular, fontSize: 24, color: starValue <= (complaintRow.rating || 0) ? COLORS.primary : COLORS.gray400 }}>
                  {starValue <= (complaintRow.rating || 0) ? "★" : "☆"}
                </Text>
              </Pressable>
            ))}
            {complaintRow.rating ? <Text style={{ fontFamily: FONTS.medium, fontSize: 13, color: COLORS.gray700 }}>{complaintRow.rating}/5</Text> : null}
          </View>
        </View>
      ))}
      {!loadingMine && !mine.length && !mineError ? (
        <View style={styles.card}><Text style={{ fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textSecondary }}>No complaints yet. Use your account phone so they appear here.</Text></View>
      ) : null}
      <View style={{ height: 16 }} />
    </ScrollView>
  );
}
