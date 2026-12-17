import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Camera, Loader2, ScanBarcode } from "lucide-react";
import { consumerApi, getTrackingToken, setTrackingToken, trackingTokenAuth } from "../services/consumerApi";
import { apiErrorMessage } from "../services/api";
import { btnGhost, btnPrimary, cardCls, ErrorBanner, Field, ParcelStatusBadge, SlaBadge, inputCls } from "../components/ui";
import { cx, prettyEnum } from "../utils/format";

const fmtDate = (value) => (value ? new Date(value).toLocaleString("en-GB") : "—");

/** Extract a tracking ID from a scanned QR/barcode payload (`MW-…|suffix` signed labels included). */
export function trackingIdFromScan(raw) {
  const match = String(raw || "").match(/MW-[A-Z]+-\d{4}-\d+/i);
  return match ? match[0].toUpperCase() : null;
}

/**
 * Consumer tracking (PWA replacement for mobile-consumer TrackScreen):
 * public logistics-only view first, then phone-OTP identity verification
 * before any personal detail, consent toggle, and post-delivery rating.
 * Optional camera scanning via the BarcodeDetector API where supported.
 */
export default function TrackPage() {
  const [searchParams] = useSearchParams();
  const [trackingId, setTrackingId] = useState(() => String(searchParams.get("trackingId") || "").toUpperCase());
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [stage, setStage] = useState("enter"); // enter | otp | verified
  const [devCode, setDevCode] = useState("");
  const [parcel, setParcel] = useState(null);
  const [publicParcel, setPublicParcel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [consent, setConsent] = useState(true);
  const [myRating, setMyRating] = useState(0);
  const [scanning, setScanning] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);

  const stopScanning = useCallback(() => {
    if (scanTimerRef.current) clearInterval(scanTimerRef.current);
    scanTimerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);

  useEffect(() => stopScanning, [stopScanning]);

  // Restore a still-valid verified session from a previous OTP verification.
  useEffect(() => {
    const token = getTrackingToken();
    const initial = String(searchParams.get("trackingId") || "").toUpperCase();
    if (token && initial) {
      consumerApi
        .get(`/tracking/${initial}`, trackingTokenAuth(token))
        .then((view) => {
          setParcel(view);
          setConsent(Boolean(view.notificationConsent));
          setStage("verified");
        })
        .catch(() => {
          /* token expired -> normal OTP flow */
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startScanning = async () => {
    setError("");
    if (!("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
      setError("Camera barcode scanning is not supported in this browser — please type the tracking ID.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setScanning(true);
      const detector = new window.BarcodeDetector({ formats: ["qr_code", "code_128", "code_39", "ean_13"] });
      // Wait a tick so the <video> element exists before attaching the stream.
      setTimeout(async () => {
        if (videoRef.current) videoRef.current.srcObject = stream;
        scanTimerRef.current = setInterval(async () => {
          try {
            const codes = await detector.detect(videoRef.current);
            const found = codes.map((c) => trackingIdFromScan(c.rawValue)).find(Boolean);
            if (found) {
              setTrackingId(found);
              stopScanning();
              setNotice(`Scanned ${found}.`);
            }
          } catch {
            /* transient decode failure — keep scanning */
          }
        }, 350);
      }, 50);
    } catch {
      setError("Camera unavailable (permission denied?) — please type the tracking ID.");
      setScanning(false);
    }
  };

  const normalizedId = () => trackingId.trim().toUpperCase();

  const loadPublic = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setPublicParcel(await consumerApi.get(`/tracking/${normalizedId()}/public`));
    } catch (err) {
      setError(apiErrorMessage(err, "Parcel not found. Check the tracking ID and try again."));
    } finally {
      setBusy(false);
    }
  };

  const requestOtp = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await consumerApi.post(`/tracking/${normalizedId()}/request-otp`, { phone });
      setStage("otp");
      setDevCode(data.devCode || "");
      if (data.devCode) setOtp(data.devCode);
      setNotice(data.message || "Verification code sent (simulated SMS).");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not send the verification code."));
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async () => {
    setBusy(true);
    setError("");
    try {
      const data = await consumerApi.post(`/tracking/${normalizedId()}/verify-otp`, { phone, code: otp });
      setTrackingToken(data.trackingToken);
      setParcel(data.parcel);
      setConsent(Boolean(data.parcel.notificationConsent));
      setStage("verified");
      setNotice("Identity verified — showing your parcel details.");
      setPublicParcel(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Verification failed. Check the code and try again."));
    } finally {
      setBusy(false);
    }
  };

  const toggleConsent = async (value) => {
    setConsent(value);
    try {
      await consumerApi.patch(
        `/tracking/${normalizedId()}/consent`,
        { notificationConsent: value },
        trackingTokenAuth(getTrackingToken())
      );
      setNotice(value ? "Alerts on — you'll get SMS/WhatsApp/email on arrival & collection." : "Alerts off — we won't message you about this parcel.");
    } catch (err) {
      setConsent(!value);
      setError(apiErrorMessage(err, "Could not update consent."));
    }
  };

  const submitRating = async (stars) => {
    setMyRating(stars);
    try {
      await consumerApi.post(
        `/tracking/${normalizedId()}/rating`,
        { rating: stars },
        trackingTokenAuth(getTrackingToken())
      );
      setNotice(`Thanks — rated ${stars}/5.`);
      setParcel((current) => (current ? { ...current, rating: stars } : current));
    } catch (err) {
      setError(apiErrorMessage(err, "Rating failed."));
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-gray-900">Track a parcel</h2>
        <p className="mt-1 text-sm text-gray-500">
          Enter your tracking ID and the phone number on the parcel. We&apos;ll send a one-time code —
          parcel details are only shown after verification. Kutsatira phukusi lanu.
        </p>
      </div>

      <ErrorBanner message={error} />
      {notice ? (
        <p className="rounded-lg border border-gray-300 bg-gray-100 px-3 py-2 text-sm text-gray-800">{notice}</p>
      ) : null}

      <div className={cx(cardCls, "space-y-3 p-5")}>
        <Field label="Tracking ID">
          <div className="flex gap-2">
            <input
              className={cx(inputCls, "uppercase")}
              value={trackingId}
              onChange={(e) => setTrackingId(e.target.value.toUpperCase())}
              placeholder="MW-MPS-2026-000001"
              autoCapitalize="characters"
            />
            <button type="button" onClick={scanning ? stopScanning : startScanning} className={cx(btnGhost, "shrink-0 justify-center")}>
              {scanning ? <Camera className="h-4 w-4" /> : <ScanBarcode className="h-4 w-4" />}
              <span className="hidden sm:inline">{scanning ? "Stop" : "Scan"}</span>
            </button>
          </div>
        </Field>
        {scanning ? (
          <video ref={videoRef} autoPlay playsInline muted className="w-full rounded-lg bg-gray-900" />
        ) : null}
        <Field label="Phone on the parcel (sender or receiver)">
          <input
            className={inputCls}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+265…"
            autoComplete="tel"
          />
        </Field>
        {stage !== "otp" ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={requestOtp} disabled={busy || !trackingId.trim() || !phone.trim()} className={cx(btnPrimary, "justify-center")}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Send verification code
            </button>
            <button type="button" onClick={loadPublic} disabled={busy || !trackingId.trim()} className={cx(btnGhost, "justify-center")}>
              Show public status only
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {devCode ? (
              <p className="text-xs text-macra-redDark">Demo mode code: {devCode} (pre-filled below in dev builds)</p>
            ) : null}
            <Field label="6-digit code from SMS">
              <input
                className={cx(inputCls, "text-center text-lg tracking-[0.4em]")}
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                autoComplete="one-time-code"
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={verifyOtp} disabled={busy} className={cx(btnPrimary, "justify-center")}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Verify & track
              </button>
              <button type="button" onClick={requestOtp} disabled={busy} className={cx(btnGhost, "justify-center")}>
                Resend code
              </button>
            </div>
          </div>
        )}
      </div>

      {publicParcel && stage !== "verified" ? (
        <div className={cx(cardCls, "space-y-2 p-5")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-extrabold text-gray-900">{publicParcel.trackingId}</p>
            <ParcelStatusBadge status={publicParcel.currentStatus} />
          </div>
          <p className="text-sm text-gray-600">
            {publicParcel.originDistrict} → {publicParcel.destinationDistrict} · {prettyEnum(publicParcel.serviceType)}
          </p>
          <p className="text-sm text-gray-600">
            Expected {fmtDate(publicParcel.expectedDeliveryAt)} · <SlaBadge status={publicParcel.slaStatus} />
          </p>
          <p className="text-xs text-gray-500">Public view shows logistics only. Verify with the parcel phone above to see your journey, alerts and rating options.</p>
        </div>
      ) : null}

      {stage === "verified" && parcel ? (
        <>
          <div className={cx(cardCls, "space-y-2 p-5")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-lg font-extrabold text-gray-900">{parcel.trackingId}</p>
              <ParcelStatusBadge status={parcel.currentStatus} />
            </div>
            <p className="text-sm text-gray-600">
              {parcel.originDistrict} → {parcel.destinationDistrict} · {prettyEnum(parcel.serviceType)}
              {parcel.operator ? ` · ${parcel.operator.code}` : ""}
            </p>
            <p className="text-sm text-gray-600">
              SLA: {prettyEnum(parcel.slaStatus)}
              {parcel.expectedDeliveryAt ? ` · Expected ${fmtDate(parcel.expectedDeliveryAt)}` : ""}
            </p>
            {parcel.receiverName ? <p className="text-sm text-gray-800">Receiver: {parcel.receiverName}</p> : null}
            {parcel.senderName ? <p className="text-sm text-gray-800">Sender: {parcel.senderName}</p> : null}
            <label className="flex items-center gap-2 pt-1 text-sm font-medium text-gray-800">
              <input
                type="checkbox"
                className="h-4 w-4 accent-macra-red"
                checked={consent}
                onChange={(e) => toggleConsent(e.target.checked)}
              />
              SMS / WhatsApp / email alerts on arrival &amp; collection
            </label>
            <p className="text-xs text-gray-500">Alerts are only sent with your consent, and this choice is recorded in the audit trail.</p>
          </div>

          <div className={cx(cardCls, "p-5")}>
            <h3 className="font-extrabold text-gray-900">Journey</h3>
            <div className="mt-2 space-y-2">
              {(parcel.events || []).map((ev, i) => (
                <div key={`${ev.eventTime}-${i}`} className="flex gap-3">
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-macra-red" />
                  <div>
                    <p className="text-sm font-bold text-gray-900">{prettyEnum(ev.eventType)}</p>
                    <p className="text-xs text-gray-500">
                      {fmtDate(ev.eventTime)}{ev.location ? ` · ${ev.location}` : ""}
                    </p>
                  </div>
                </div>
              ))}
              {!parcel.events?.length ? <p className="text-sm text-gray-500">No scan events yet.</p> : null}
            </div>
          </div>

          <div className={cx(cardCls, "space-y-3 p-5")}>
            <h3 className="font-extrabold text-gray-900">Rate this delivery</h3>
            <div className="flex gap-1" role="radiogroup" aria-label="Rate this delivery">
              {[1, 2, 3, 4, 5].map((starValue) => (
                <button
                  key={starValue}
                  type="button"
                  role="radio"
                  aria-checked={starValue <= myRating}
                  aria-label={`${starValue} star${starValue === 1 ? "" : "s"}`}
                  onClick={() => submitRating(starValue)}
                  className={cx("text-3xl leading-none", starValue <= (myRating || parcel.rating || 0) ? "text-macra-red" : "text-gray-300")}
                >
                  ★
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to={`/consumer/assistant?trackingId=${encodeURIComponent(parcel.trackingId)}`} className={cx(btnGhost, "justify-center")}>
                Ask the tracking assistant (EN / Chichewa)
              </Link>
              <Link to={`/consumer/complaints?trackingId=${encodeURIComponent(parcel.trackingId)}`} className={cx(btnPrimary, "justify-center")}>
                Lodge a complaint
              </Link>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
