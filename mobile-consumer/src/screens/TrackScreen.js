import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { api, getTrackingToken, setTrackingToken } from "../services/api";
import { ConsentRow, COLORS, PrimaryButton, StatusBadge, styles, TextField } from "../components/ui";

export default function TrackScreen({ user, onAskChat, onLodgeComplaint }) {
  const [trackingId, setTrackingId] = useState("MW-MPS-2026-000001");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [stage, setStage] = useState("enter"); // enter | otp | verified
  const [devCode, setDevCode] = useState("");
  const [parcel, setParcel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [consent, setConsent] = useState(true);
  const [myRating, setMyRating] = useState(0);

  useEffect(() => {
    (async () => {
      const token = await getTrackingToken();
      if (token && trackingId) {
        try {
          const view = await api.get(`/tracking/${trackingId.trim().toUpperCase()}`, { trackingToken: token });
          setParcel(view);
          setConsent(Boolean(view.notificationConsent));
          setStage("verified");
        } catch {
          /* token expired -> normal OTP flow */
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestOtp = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await api.post(`/tracking/${trackingId.trim().toUpperCase()}/request-otp`, { phone });
      setStage("otp");
      setDevCode(data.devCode || "");
      setNotice(data.message || "Verification code sent (simulated SMS).");
    } catch (err) {
      setError(err.message || "Could not send the verification code.");
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async () => {
    setBusy(true);
    setError("");
    try {
      const data = await api.post(`/tracking/${trackingId.trim().toUpperCase()}/verify-otp`, { phone, code: otp });
      await setTrackingToken(data.trackingToken);
      setParcel(data.parcel);
      setConsent(Boolean(data.parcel.notificationConsent));
      setStage("verified");
      setNotice("Identity verified â€” showing your parcel details.");
    } catch (err) {
      setError(err.message || "Verification failed. Check the code and try again.");
    } finally {
      setBusy(false);
    }
  };

  const toggleConsent = async (value) => {
    setConsent(value);
    try {
      const token = await getTrackingToken();
      await api.patch(`/tracking/${trackingId.trim().toUpperCase()}/consent`, { notificationConsent: value }, { trackingToken: token });
      setNotice(value ? "Alerts on â€” you'll get SMS/WhatsApp/email on arrival & collection." : "Alerts off â€” we won't message you about this parcel.");
    } catch (err) {
      setConsent(!value);
      setError(err.message || "Could not update consent.");
    }
  };

  const submitRating = async (stars) => {
    setMyRating(stars);
    try {
      const token = await getTrackingToken();
      await api.post(`/tracking/${trackingId.trim().toUpperCase()}/rating`, { rating: stars }, { trackingToken: token });
      setNotice(`Thanks â€” rated ${stars}/5.`);
    } catch (err) {
      setError(err.message || "Rating failed.");
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Text style={styles.title}>Track a parcel</Text>
      <Text style={styles.subtitle}>
        Enter your tracking ID and the phone number on the parcel. We'll send a one-time code â€”
        parcel details are only shown after verification.
      </Text>

      {error ? <View style={styles.bannerError}><Text style={styles.bannerText}>{error}</Text></View> : null}
      {notice ? <View style={styles.bannerOk}><Text style={styles.bannerText}>{notice}</Text></View> : null}

      <View style={styles.card}>
        <TextField label="Tracking ID" value={trackingId} onChangeText={setTrackingId} autoCapitalize="characters" placeholder="MW-MPS-2026-000001" />
        <TextField label="Phone on the parcel (sender or receiver)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+265â€¦" />
        {stage !== "otp" ? (
          <PrimaryButton title="Send verification code" onPress={requestOtp} loading={busy} dark />
        ) : (
          <>
            {devCode ? (
              <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: COLORS.primaryDark }}>Demo mode code: {devCode} (pre-filled below in dev builds)</Text>
            ) : null}
            <TextField
              label="6-digit code from SMS"
              value={otp}
              onChangeText={(v) => setOtp(v.replace(/\D/g, "").slice(0, 6) || devCode)}
              keyboardType="number-pad"
              placeholder={devCode || "123456"}
            />
            <PrimaryButton title="Verify & track" onPress={verifyOtp} loading={busy} />
            <PrimaryButton title="Resend code" onPress={requestOtp} ghost />
          </>
        )}
      </View>

      {stage === "verified" && parcel ? (
        <>
          <View style={styles.card}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontFamily: "Inter_800ExtraBold", fontWeight: "800", color: COLORS.ink, fontSize: 16 }}>{parcel.trackingId}</Text>
              <StatusBadge status={parcel.currentStatus} />
            </View>
            <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13, color: COLORS.textSecondary }}>
              {parcel.originDistrict} â†’ {parcel.destinationDistrict} Â· {String(parcel.serviceType).replaceAll("_", " ")}
              {parcel.operator ? ` Â· ${parcel.operator.code}` : ""}
            </Text>
            <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13, color: COLORS.textSecondary }}>
              SLA: {String(parcel.slaStatus).replaceAll("_", " ")}
              {parcel.expectedDeliveryAt ? ` Â· Expected ${new Date(parcel.expectedDeliveryAt).toLocaleString()}` : ""}
            </Text>
            {parcel.receiverName ? <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13 }}>Receiver: {parcel.receiverName}</Text> : null}
            <View style={{ height: 6 }} />
            <ConsentRow value={consent} onChange={toggleConsent} />
          </View>

          <View style={styles.card}>
            <Text style={{ fontFamily: "Inter_800ExtraBold", fontWeight: "800", color: COLORS.ink }}>Journey</Text>
            {(parcel.events || []).map((ev, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 10, paddingVertical: 4 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.primary, marginTop: 4 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: "Inter_700Bold", fontWeight: "700", fontSize: 13 }}>{String(ev.eventType).replaceAll("_", " ")}</Text>
                  <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: COLORS.textSecondary }}>
                    {new Date(ev.eventTime).toLocaleString()}{ev.location ? ` Â· ${ev.location}` : ""}
                  </Text>
                </View>
              </View>
            ))}
            {!parcel.events?.length ? <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13, color: COLORS.textSecondary }}>No scan events yet.</Text> : null}
          </View>

          <View style={styles.card}>
            <Text style={{ fontFamily: "Inter_800ExtraBold", fontWeight: "800", color: COLORS.ink }}>Rate this delivery</Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {[1, 2, 3, 4, 5].map((starValue) => (
                <Pressable key={starValue} onPress={() => submitRating(starValue)} hitSlop={6}>
                  <Text style={{ fontFamily: "Inter_400Regular", fontSize: 28, color: starValue <= myRating ? COLORS.primary : "#CFCFCF" }}>â˜…</Text>
                </Pressable>
              ))}
            </View>
            <PrimaryButton title="Ask the tracking assistant (EN / Chichewa)" onPress={() => onAskChat?.(parcel.trackingId)} ghost />
            <PrimaryButton title="Lodge a complaint" onPress={() => onLodgeComplaint?.(parcel.trackingId)} dark />
          </View>
        </>
      ) : null}
      <View style={{ height: 16 }} />
    </ScrollView>
  );
}

