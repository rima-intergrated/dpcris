import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { api, getTrackingToken, setTrackingToken } from "../services/api";
import { ConsentRow, COLORS, FONTS, PrimaryButton, StatusBadge, styles, TextField } from "../components/ui";

const EVENT_DOT = {
  REGISTERED: "#9E9E9E",
  DISPATCHED: "#0EA5E9",
  IN_TRANSIT: "#F59E0B",
  ARRIVED: "#10B981",
  COLLECTED: "#059669",
  RETURNED: "#EF4444",
  CANCELLED: "#9E9E9E",
};

const maskPhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length < 3 ? "your phone" : `…${digits.slice(-3)}`;
};

export default function TrackScreen({ user, onAskChat, onLodgeComplaint }) {
  const [trackingId, setTrackingId] = useState(__DEV__ ? "MW-MPS-2026-000001" : "");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [stage, setStage] = useState("enter"); // enter | otp | verified
  const [devCode, setDevCode] = useState("");
  const [parcel, setParcel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [consent, setConsent] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const [myRating, setMyRating] = useState(0);
  const [ratingBusy, setRatingBusy] = useState(false);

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
      if (data.devCode) setOtp(data.devCode);
      setNotice(`${data.message || "Verification code sent."} It was sent by SMS to ${maskPhone(phone)}.`);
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
      setNotice("Identity verified - showing your parcel details.");
    } catch (err) {
      setError(err.message || "Verification failed. Check the code and try again.");
    } finally {
      setBusy(false);
    }
  };

  const changePhone = (value) => {
    setPhone(value);
    if (stage === "otp") {
      // Editing the number invalidates the code that was sent.
      setStage("enter");
      setOtp("");
      setDevCode("");
    }
  };

  const toggleConsent = async (value) => {
    if (consentBusy) return;
    setConsent(value);
    setConsentBusy(true);
    try {
      const token = await getTrackingToken();
      await api.patch(`/tracking/${trackingId.trim().toUpperCase()}/consent`, { notificationConsent: value }, { trackingToken: token });
      setNotice(value ? "Alerts on - you'll get SMS/WhatsApp/email on arrival & collection." : "Alerts off - we won't message you about this parcel.");
    } catch (err) {
      setConsent(!value);
      setError(err.message || "Could not update consent.");
    } finally {
      setConsentBusy(false);
    }
  };

  const submitRating = async (stars) => {
    if (ratingBusy) return;
    const previous = myRating || parcel?.rating || 0;
    setMyRating(stars);
    setRatingBusy(true);
    try {
      const token = await getTrackingToken();
      await api.post(`/tracking/${trackingId.trim().toUpperCase()}/rating`, { rating: stars }, { trackingToken: token });
      setParcel((current) => (current ? { ...current, rating: stars } : current));
      setNotice(`Thanks - rated ${stars}/5.`);
    } catch (err) {
      setMyRating(previous);
      setError(err.message || "Rating failed.");
    } finally {
      setRatingBusy(false);
    }
  };

  const canRequestOtp = Boolean(trackingId.trim() && phone.trim());
  const displayedRating = myRating || parcel?.rating || 0;
  const delivered = parcel?.currentStatus === "COLLECTED";

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Track a parcel</Text>
      <Text style={styles.subtitle}>
        Enter your tracking ID and the phone number on the parcel. We'll send a one-time code -
        parcel details are only shown after verification.
      </Text>

      {error ? (
        <View style={styles.bannerError} accessibilityLiveRegion="assertive"><Text style={styles.bannerText}>{error}</Text></View>
      ) : null}
      {notice ? (
        <View style={styles.bannerOk} accessibilityLiveRegion="polite"><Text style={styles.bannerText}>{notice}</Text></View>
      ) : null}

      <View style={styles.card}>
        <TextField label="Tracking ID" value={trackingId} onChangeText={setTrackingId} autoCapitalize="characters" placeholder="MW-MPS-2026-000001" required />
        <TextField
          label="Phone on the parcel (sender or receiver)"
          value={phone}
          onChangeText={changePhone}
          keyboardType="phone-pad"
          placeholder="+265… or 0888…"
          required
          editable={stage !== "verified"}
        />
        {stage === "enter" ? (
          <>
            <PrimaryButton title="Send verification code" onPress={requestOtp} loading={busy} disabled={!canRequestOtp} dark />
            {!canRequestOtp ? (
              <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textSecondary }}>
                Enter your tracking ID and parcel phone number to continue.
              </Text>
            ) : null}
          </>
        ) : stage === "otp" ? (
          <>
            {devCode ? (
              <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textSecondary }}>Demo mode code: {devCode} (pre-filled in dev builds)</Text>
            ) : null}
            <TextField
              label="6-digit code from SMS"
              value={otp}
              onChangeText={(v) => setOtp(v.replace(/\D/g, "").slice(0, 6))}
              keyboardType="number-pad"
              placeholder="123456"
              maxLength={6}
              required
            />
            <PrimaryButton title="Verify & track" onPress={verifyOtp} loading={busy} disabled={otp.length < 6} />
            <PrimaryButton title="Resend code" onPress={requestOtp} ghost />
            <PrimaryButton title="Use a different number" onPress={() => { setStage("enter"); setOtp(""); setDevCode(""); }} ghost />
          </>
        ) : null}
      </View>

      {stage === "verified" && parcel ? (
        <>
          <View style={styles.card}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Text style={{ fontFamily: FONTS.extraBold, fontWeight: "800", color: COLORS.ink, fontSize: 17, flexShrink: 1 }}>{parcel.trackingId}</Text>
              <StatusBadge status={parcel.currentStatus} />
            </View>
            <Text style={{ fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19, color: COLORS.textSecondary }}>
              {parcel.originDistrict} → {parcel.destinationDistrict} · {String(parcel.serviceType).replaceAll("_", " ")}
              {parcel.operator ? ` · ${parcel.operator.code}` : ""}
            </Text>
            <Text style={{ fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19, color: COLORS.textSecondary }}>
              SLA: {String(parcel.slaStatus).replaceAll("_", " ")}
              {parcel.expectedDeliveryAt ? ` · Expected ${new Date(parcel.expectedDeliveryAt).toLocaleString()}` : ""}
            </Text>
            {parcel.receiverName ? <Text style={{ fontFamily: FONTS.regular, fontSize: 14 }}>Receiver: {parcel.receiverName}</Text> : null}
            <View style={{ height: 4 }} />
            <ConsentRow value={consent} onChange={toggleConsent} />
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Journey</Text>
            {(parcel.events || []).map((ev, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 10, paddingVertical: 4 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: EVENT_DOT[ev.eventType] || COLORS.gray400, marginTop: 4 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONTS.bold, fontWeight: "700", fontSize: 14 }}>{String(ev.eventType).replaceAll("_", " ")}</Text>
                  <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: COLORS.textSecondary }}>
                    {new Date(ev.eventTime).toLocaleString()}{ev.location ? ` · ${ev.location}` : ""}
                  </Text>
                </View>
              </View>
            ))}
            {!parcel.events?.length ? (
              <Text style={{ fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textSecondary }}>No scan events yet.</Text>
            ) : null}
          </View>

          <View style={styles.card}>
            {delivered ? (
              <>
                <Text style={styles.sectionTitle}>Rate this delivery</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }} accessibilityRole="radiogroup" accessibilityLabel="Rate this delivery">
                  {[1, 2, 3, 4, 5].map((starValue) => (
                    <Pressable
                      key={starValue}
                      onPress={() => submitRating(starValue)}
                      disabled={ratingBusy}
                      accessibilityRole="radio"
                      accessibilityLabel={`${starValue} star${starValue === 1 ? "" : "s"}`}
                      accessibilityState={{ checked: starValue <= displayedRating, disabled: ratingBusy }}
                      hitSlop={4}
                      style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
                    >
                      <Text style={{ fontFamily: FONTS.regular, fontSize: 30, color: starValue <= displayedRating ? COLORS.primary : COLORS.gray400 }}>
                        {starValue <= displayedRating ? "★" : "☆"}
                      </Text>
                    </Pressable>
                  ))}
                  {displayedRating ? <Text style={{ fontFamily: FONTS.medium, fontSize: 14, color: COLORS.gray700 }}>{displayedRating}/5</Text> : null}
                </View>
              </>
            ) : (
              <Text style={{ fontFamily: FONTS.regular, fontSize: 14, color: COLORS.textSecondary }}>
                You can rate this delivery once it has been collected.
              </Text>
            )}
            <PrimaryButton title="Ask the tracking assistant (EN / Chichewa)" onPress={() => onAskChat?.(parcel.trackingId)} ghost />
            <PrimaryButton title="Lodge a complaint" onPress={() => onLodgeComplaint?.(parcel.trackingId)} dark />
          </View>
        </>
      ) : null}
      <View style={{ height: 16 }} />
    </ScrollView>
  );
}
