import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Camera, Loader2, ScanBarcode, Star } from "lucide-react";
import { clearTrackingToken, consumerApi, getTrackingToken, setTrackingToken, trackingTokenAuth } from "../services/consumerApi";
import { apiErrorMessage } from "../services/api";
import { btnGhost, btnPrimary, cardCls, ErrorBanner, Field, Notice, ParcelStatusBadge, SlaBadge, inputCls } from "../components/ui";
import { cx, dateTime, prettyEnum } from "../utils/format";
import OfflineChannelsHelp from "./OfflineChannels";

/** Extract a tracking ID from a scanned QR/barcode payload (`MW-…|suffix` signed labels included). */
export function trackingIdFromScan(raw) {
  const match = String(raw || "").match(/MW-[A-Z]+-\d{4}-\d+/i);
  return match ? match[0].toUpperCase() : null;
}

/** Mask a phone for echo-back ("...111") without revealing the full number. */
function maskPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length < 3) return "your phone";
  return `…${digits.slice(-3)}`;
}

const EVENT_DOT = {
  REGISTERED: "bg-gray-400",
  DISPATCHED: "bg-sky-500",
  IN_TRANSIT: "bg-amber-500",
  ARRIVED: "bg-emerald-500",
  COLLECTED: "bg-emerald-600",
  RETURNED: "bg-red-500",
  CANCELLED: "bg-gray-400",
};

const NEXT_STEP = {
  REGISTERED: "Waiting to be dispatched from the origin branch.",
  DISPATCHED: "Handed to the courier — on its way toward the destination.",
  IN_TRANSIT: "Moving between branches. Keep the parcel phone nearby for arrival alerts.",
  ARRIVED: "Arrived at the destination branch — go to collect with your tracking ID.",
  COLLECTED: "Delivered. You can rate this delivery below.",
  RETURNED: "This parcel is being returned. Contact the operator branch for details.",
  CANCELLED: "This parcel was cancelled. Contact the operator if this is unexpected.",
};

function scrollBehavior() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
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
  const [consent, setConsent] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const [myRating, setMyRating] = useState(0);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [scanning, setScanning] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);
  const otpRef = useRef(null);
  const resultRef = useRef(null);

  const stopScanning = useCallback(() => {
    if (scanTimerRef.current) clearInterval(scanTimerRef.current);
    scanTimerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);

  useEffect(() => stopScanning, [stopScanning]);

  // Move focus (and scroll) to the OTP field as soon as the code step appears.
  useEffect(() => {
    if (stage === "otp") otpRef.current?.focus({ preventScroll: false });
  }, [stage]);

  const scrollToResult = useCallback(() => {
    setTimeout(() => resultRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" }), 60);
  }, []);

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
              setNotice(`Scanned ${found}. Now enter the phone number on the parcel.`);
            }
          } catch {
            /* transient decode failure — keep scanning */
          }
        }, 600);
      }, 50);
    } catch {
      setError("Camera unavailable (permission denied?) — please type the tracking ID.");
      setScanning(false);
    }
  };

  const normalizedId = () => trackingId.trim().toUpperCase();

  const resetToEnter = (clearPhone = false) => {
    setStage("enter");
    setOtp("");
    setDevCode("");
    if (clearPhone) setPhone("");
  };

  const changePhone = (value) => {
    setPhone(value);
    // Editing the number after a code was sent invalidates that code.
    if (stage === "otp") resetToEnter();
  };

  const loadPublic = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setPublicParcel(await consumerApi.get(`/tracking/${normalizedId()}/public`));
      scrollToResult();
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
      setNotice(
        `${data.message || "Verification code sent."} It was sent by SMS to ${maskPhone(phone)} — enter the 6 digits below.`
      );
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
      scrollToResult();
    } catch (err) {
      setError(apiErrorMessage(err, "Verification failed. Check the code and try again."));
    } finally {
      setBusy(false);
    }
  };

  const trackAnother = () => {
    clearTrackingToken();
    setTrackingId("");
    resetToEnter(true);
    setParcel(null);
    setPublicParcel(null);
    setMyRating(0);
    setConsent(false);
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

  const toggleConsent = async (value) => {
    if (consentBusy) return;
    setConsent(value);
    setConsentBusy(true);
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
      await consumerApi.post(
        `/tracking/${normalizedId()}/rating`,
        { rating: stars },
        trackingTokenAuth(getTrackingToken())
      );
      setNotice(`Thanks — rated ${stars}/5.`);
      setParcel((current) => (current ? { ...current, rating: stars } : current));
    } catch (err) {
      setMyRating(previous);
      setError(apiErrorMessage(err, "Rating failed."));
    } finally {
      setRatingBusy(false);
    }
  };

  const onFormSubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    if (stage === "otp") {
      if (otp.length === 6) verifyOtp();
    } else if (trackingId.trim() && phone.trim()) {
      requestOtp();
    }
  };

  const displayedRating = myRating || parcel?.rating || 0;
  const canRequestOtp = Boolean(trackingId.trim() && phone.trim());

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-gray-900">Track a parcel</h2>
        <p className="mt-1 text-sm leading-relaxed text-gray-600">
          Enter your tracking ID and the phone number on the parcel. We&apos;ll send a one-time code by SMS —
          parcel details are only shown after verification. Kutsatira phukusi lanu.
        </p>
      </div>

      <ErrorBanner message={error} />
      <Notice>{notice || null}</Notice>

      <form onSubmit={onFormSubmit} className={cx(cardCls, "space-y-3 p-4 sm:p-5")}>
        <Field label="Tracking ID" required>
          <div className="flex gap-2">
            <input
              className={cx(inputCls, "uppercase !rounded-full pl-5")}
              value={trackingId}
              onChange={(e) => setTrackingId(e.target.value.toUpperCase())}
              placeholder="MW-MPS-2026-000001"
              autoCapitalize="characters"
              autoComplete="off"
            />
            <button
              type="button"
              onClick={scanning ? stopScanning : startScanning}
              aria-label={scanning ? "Stop scanning" : "Scan tracking ID with camera"}
              className={cx(btnGhost, "shrink-0 justify-center !rounded-full px-4")}
            >
              {scanning ? <Camera className="h-4 w-4" aria-hidden="true" /> : <ScanBarcode className="h-4 w-4" aria-hidden="true" />}
              {scanning ? "Stop scan" : "Scan"}
            </button>
          </div>
        </Field>
        {scanning ? (
          <div className="space-y-2">
            <video ref={videoRef} autoPlay playsInline muted className="aspect-[4/3] w-full rounded-lg border border-gray-300 bg-gray-900 object-cover" />
            <p className="text-sm text-gray-600" role="status">
              Point the camera at the QR/barcode on the parcel label.
            </p>
            <button type="button" onClick={stopScanning} className={cx(btnGhost, "min-h-11 w-full justify-center")}>
              Cancel scanning
            </button>
          </div>
        ) : null}
        <Field
          label="Phone on the parcel (sender or receiver)"
          id="track-phone"
          required
          hint="Use the number given when the parcel was sent — +265… or 0888… both work. The SMS code goes to this number."
        >
          <input
            className={cx(inputCls, "!rounded-full pl-5")}
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => changePhone(e.target.value)}
            placeholder="+265… or 0888…"
            autoComplete="tel"
            disabled={stage === "verified"}
          />
        </Field>
        {stage === "enter" ? (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy || !canRequestOtp} className={cx(btnPrimary, "flex-1 justify-center sm:flex-none")}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null} Send verification code
              </button>
              <button type="button" onClick={loadPublic} disabled={busy || !trackingId.trim()} className={cx(btnGhost, "flex-1 justify-center sm:flex-none")}>
                Show public status only
              </button>
            </div>
            {!canRequestOtp ? (
              <p className="text-xs text-gray-600">Enter your tracking ID and parcel phone number to continue. You can also scan the label above.</p>
            ) : null}
          </>
        ) : stage === "otp" ? (
          <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3" role="group" aria-label="Verify your phone number">
            {devCode ? (
              <p className="text-xs text-gray-600">Demo mode code: {devCode} (pre-filled below in dev builds)</p>
            ) : null}
            <p className="text-sm text-gray-700">
              Code sent by SMS to <strong>{maskPhone(phone)}</strong>. Enter all 6 digits below.
            </p>
            <Field label="6-digit code from SMS" id="track-otp" required hint="Check your SMS messages for the 6-digit code.">
              <input
                ref={otpRef}
                className={cx(inputCls, "text-center text-lg tracking-[0.4em]")}
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                autoComplete="one-time-code"
                aria-describedby="track-otp-hint"
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy || otp.length < 6} className={cx(btnPrimary, "flex-1 justify-center sm:flex-none")}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null} Verify &amp; track
              </button>
              <button type="button" onClick={requestOtp} disabled={busy} className={cx(btnGhost, "flex-1 justify-center sm:flex-none")}>
                Resend code
              </button>
              <button
                type="button"
                onClick={() => resetToEnter()}
                disabled={busy}
                className={cx(btnGhost, "w-full justify-center sm:w-auto")}
              >
                Use a different number
              </button>
            </div>
            {otp.length > 0 && otp.length < 6 ? (
              <p className="text-xs text-gray-600">{6 - otp.length} more digit{6 - otp.length === 1 ? "" : "s"} needed.</p>
            ) : null}
          </div>
        ) : null}
      </form>

      <div className={cx(cardCls, "p-4 text-center text-sm sm:p-5")}>
        <OfflineChannelsHelp />
      </div>

      {publicParcel && stage !== "verified" ? (
        <div ref={resultRef} className={cx(cardCls, "scroll-mt-32 space-y-2 p-4 sm:p-5")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-extrabold text-gray-900">{publicParcel.trackingId}</p>
            <ParcelStatusBadge status={publicParcel.currentStatus} />
          </div>
          <p className="text-sm text-gray-600">
            {publicParcel.originDistrict} → {publicParcel.destinationDistrict} · {prettyEnum(publicParcel.serviceType)}
          </p>
          <p className="text-sm text-gray-600">
            Expected {dateTime(publicParcel.expectedDeliveryAt)} · <SlaBadge status={publicParcel.slaStatus} />
          </p>
          {NEXT_STEP[publicParcel.currentStatus] ? (
            <p className="text-sm font-medium text-gray-800">{NEXT_STEP[publicParcel.currentStatus]}</p>
          ) : null}
          <p className="text-xs leading-relaxed text-gray-600">Public view shows logistics only. Verify with the parcel phone above to see your journey, alerts and rating options.</p>
        </div>
      ) : null}

      {stage === "verified" && parcel ? (
        <>
          <div ref={resultRef} className={cx(cardCls, "scroll-mt-32 space-y-2 p-4 sm:p-5")}>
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
              {parcel.expectedDeliveryAt ? ` · Expected ${dateTime(parcel.expectedDeliveryAt)}` : ""}
            </p>
            {NEXT_STEP[parcel.currentStatus] ? (
              <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-800">{NEXT_STEP[parcel.currentStatus]}</p>
            ) : null}
            {parcel.receiverName ? <p className="text-sm text-gray-800">Receiver: {parcel.receiverName}</p> : null}
            {parcel.senderName ? <p className="text-sm text-gray-800">Sender: {parcel.senderName}</p> : null}
            <label className="flex min-h-11 cursor-pointer items-center gap-3 pt-1 text-sm font-medium text-gray-800">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-macra-redDark"
                checked={consent}
                disabled={consentBusy}
                onChange={(e) => toggleConsent(e.target.checked)}
              />
              <span>SMS / WhatsApp / email alerts on arrival &amp; collection</span>
            </label>
            <p className="text-xs leading-relaxed text-gray-600">Alerts are only sent with your consent, and this choice is recorded in the audit trail.</p>
            <button type="button" onClick={trackAnother} className={cx(btnGhost, "mt-1 w-full justify-center sm:w-auto")}>
              Track another parcel
            </button>
          </div>

          <div className={cx(cardCls, "p-4 sm:p-5")}>
            <h3 className="font-extrabold text-gray-900">Journey</h3>
            <div className="mt-2 space-y-2">
              {(parcel.events || []).map((ev, i) => (
                <div key={`${ev.eventTime}-${i}`} className="flex gap-3">
                  <span className={cx("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", EVENT_DOT[ev.eventType] || "bg-gray-400")} aria-hidden="true" />
                  <div>
                    <p className="text-sm font-bold text-gray-900">{prettyEnum(ev.eventType)}</p>
                    <p className="text-xs text-gray-600">
                      {dateTime(ev.eventTime)}{ev.location ? ` · ${ev.location}` : ""}
                    </p>
                  </div>
                </div>
              ))}
              {!parcel.events?.length ? <p className="text-sm text-gray-600">No scan events yet.</p> : null}
            </div>
          </div>

          <div className={cx(cardCls, "space-y-3 p-4 sm:p-5")}>
            {parcel.currentStatus === "COLLECTED" ? (
              <>
                <h3 className="font-extrabold text-gray-900">Rate this delivery</h3>
                <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Rate this delivery">
                  {[1, 2, 3, 4, 5].map((starValue) => (
                    <button
                      key={starValue}
                      type="button"
                      role="radio"
                      aria-checked={starValue <= displayedRating}
                      aria-label={`${starValue} star${starValue === 1 ? "" : "s"}`}
                      disabled={ratingBusy}
                      onClick={() => submitRating(starValue)}
                      className={cx(
                        "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal disabled:opacity-60",
                        starValue <= displayedRating ? "text-macra-red" : "text-gray-500"
                      )}
                    >
                      <Star className="h-7 w-7" fill={starValue <= displayedRating ? "currentColor" : "none"} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ))}
                  {displayedRating ? (
                    <span role="status" className="ml-1 text-sm font-medium text-gray-700">
                      {displayedRating}/5
                    </span>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="text-sm text-gray-600">You can rate this delivery once it has been collected.</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Link to={`/consumer/assistant?trackingId=${encodeURIComponent(parcel.trackingId)}`} className={cx(btnGhost, "flex-1 justify-center sm:flex-none")}>
                Ask the tracking assistant (EN / Chichewa)
              </Link>
              <Link to={`/consumer/complaints?trackingId=${encodeURIComponent(parcel.trackingId)}`} className={cx(btnPrimary, "flex-1 justify-center sm:flex-none")}>
                Lodge a complaint
              </Link>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
