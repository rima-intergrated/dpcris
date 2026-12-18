import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, Loader2, SendHorizonal } from "lucide-react";
import { consumerApi, getTrackingToken, setTrackingToken } from "../services/consumerApi";
import { apiErrorMessage } from "../services/api";
import { Badge, btnGhost, btnPrimary, cardCls, ErrorBanner, Field, inputCls, Notice } from "../components/ui";
import { cx } from "../utils/format";

const QUICK_EN = ["Where is my parcel?", "Has it arrived?", "Has it been delayed?"];
const QUICK_NY = ["Phukusi langa lili kuti?", "Kodi phukusi langa lafika?", "Kodi lachedwa?"];

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macra-charcoal focus-visible:ring-offset-2";

/**
 * Identity-verified tracking assistant (PWA port of mobile-consumer
 * ChatScreen): guided tracking ID / phone / OTP fields ride along with every
 * message; the server reveals parcel details only after OTP verification or
 * with a valid tracking token from a previous verified session.
 */
export default function AssistantPage() {
  const [searchParams] = useSearchParams();
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "bot",
      text: "Moni! Hello! I'm the DPCRIS tracking assistant.\nNdingakuthandizeni kutsatira phukusi lanu / I can track your parcel — share your tracking ID (MW-…).",
    },
  ]);
  const [input, setInput] = useState("");
  const [trackingId, setTrackingId] = useState(() => String(searchParams.get("trackingId") || "").toUpperCase());
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [language, setLanguage] = useState("en"); // en | ny
  const [trackingToken, setTokenState] = useState(() => getTrackingToken());
  const [devOtp, setDevOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpNotice, setOtpNotice] = useState("");
  const [otpError, setOtpError] = useState("");
  const [showIdentity, setShowIdentity] = useState(true);
  const scrollRef = useRef(null);

  useEffect(() => {
    const initial = String(searchParams.get("trackingId") || "").toUpperCase();
    if (initial) setTrackingId(initial);
  }, [searchParams]);

  useEffect(() => {
    if (trackingToken) setShowIdentity(false);
  }, [trackingToken]);

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: reduced ? "auto" : "smooth" });
  }, [messages, busy]);

  const push = (role, text) =>
    setMessages((current) => [...current, { id: `${Date.now()}-${Math.random()}`, role, text }]);

  const sendCode = async () => {
    setOtpBusy(true);
    setOtpError("");
    setOtpNotice("");
    try {
      const data = await consumerApi.post(`/tracking/${trackingId.trim().toUpperCase()}/request-otp`, { phone });
      if (data.devCode) {
        setDevOtp(data.devCode);
        setOtp(data.devCode);
      }
      setOtpNotice(`${data.message || "Verification code sent."} Enter the 6-digit SMS code below, then send a message.`);
    } catch (err) {
      setOtpError(apiErrorMessage(err, "Could not send the verification code. Check the tracking ID and phone number."));
    } finally {
      setOtpBusy(false);
    }
  };

  const send = async (rawText) => {
    const text = (rawText ?? input).trim();
    if (!text || busy) return;
    push("user", text);
    setInput("");
    setBusy(true);
    try {
      const data = await consumerApi.post("/chatbot/message", {
        message: text,
        trackingId: trackingId || undefined,
        phone: phone || undefined,
        otpCode: otp.length === 6 ? otp : undefined,
        trackingToken: trackingToken || undefined,
        language,
      });
      push("bot", data.reply);
      if (data.session?.trackingId) setTrackingId(data.session.trackingId);
      if (data.language) setLanguage(data.language);
      if (data.devOtp) {
        setDevOtp(data.devOtp);
        setOtp(data.devOtp);
      }
      if (data.trackingToken) {
        setTokenState(data.trackingToken);
        setTrackingToken(data.trackingToken);
        setOtp("");
        setDevOtp("");
      }
    } catch (err) {
      push("bot", `${apiErrorMessage(err, "Sorry — something went wrong.")} / Pepani, chinawonongeka. Yesaninso.`);
    } finally {
      setBusy(false);
    }
  };

  const quick = language === "ny" ? QUICK_NY : QUICK_EN;
  const canSendCode = Boolean(trackingId.trim() && phone.trim());

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-xl font-extrabold text-gray-900">Tracking assistant</h2>
        <p className="mt-1 text-sm leading-relaxed text-gray-600">
          English · Chichewa — verification required before parcel details are shared.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setLanguage("en")}
          aria-pressed={language === "en"}
          className={cx(
            `inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-inset ${FOCUS_RING}`,
            language === "en" ? "bg-macra-redDark text-white ring-macra-redDark" : "bg-white text-gray-700 ring-gray-300"
          )}
        >
          English
        </button>
        <button
          type="button"
          onClick={() => setLanguage("ny")}
          aria-pressed={language === "ny"}
          className={cx(
            `inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-inset ${FOCUS_RING}`,
            language === "ny" ? "bg-macra-redDark text-white ring-macra-redDark" : "bg-white text-gray-700 ring-gray-300"
          )}
        >
          Chichewa
        </button>
        {trackingToken ? (
          <Badge tone="ink">
            <Check className="h-3.5 w-3.5" aria-hidden="true" /> Verified session
          </Badge>
        ) : null}
      </div>

      {!showIdentity && trackingToken ? (
        <div className={cx(cardCls, "flex flex-wrap items-center justify-between gap-2 p-3")}>
          <p className="text-sm text-gray-700">
            <strong>Verified</strong>
            {trackingId ? ` for ${trackingId}` : " parcel session"} — you can ask about your parcel below.
          </p>
          <button type="button" onClick={() => setShowIdentity(true)} className={cx(btnGhost, "justify-center")}>
            Change parcel / number
          </button>
        </div>
      ) : (
        <div className={cx(cardCls, "space-y-3 p-4 sm:p-5")}>
          {!trackingToken ? (
            <p className="text-sm leading-relaxed text-gray-600">
              To see parcel details: enter your tracking ID and the phone on the parcel, tap{" "}
              <strong>Send SMS code</strong>, then enter the 6-digit code and send a message such as
              “Where is my parcel?”
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr]">
            <Field label="Tracking ID" id="assistant-tracking-id" required>
              <input
                className={cx(inputCls, "uppercase")}
                value={trackingId}
                onChange={(e) => setTrackingId(e.target.value.toUpperCase())}
                placeholder="MW-MPS-2026-…"
                autoCapitalize="characters"
                autoComplete="off"
              />
            </Field>
            <Field
              label="Phone on the parcel"
              id="assistant-phone"
              required
              hint="+265… or 0888… — sender or receiver number."
            >
              <input
                className={inputCls}
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+265…"
                autoComplete="tel"
              />
            </Field>
          </div>
          <Field
            label="SMS verification code (6 digits)"
            id="assistant-otp"
            hint={devOtp ? `Demo code: ${devOtp} (pre-filled).` : "Sent by SMS after you tap Send SMS code."}
          >
            <input
              className={cx(inputCls, "text-center text-base tracking-[0.3em] sm:text-lg")}
              value={otp}
              inputMode="numeric"
              maxLength={6}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              placeholder="123456"
              autoComplete="one-time-code"
            />
          </Field>
          <ErrorBanner message={otpError} onRetry={canSendCode ? sendCode : undefined} />
          <Notice>{otpNotice || null}</Notice>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={sendCode} disabled={otpBusy || !canSendCode} className={cx(btnPrimary, "flex-1 justify-center sm:flex-none")}>
              {otpBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null} Send SMS code
            </button>
            {trackingToken ? (
              <button type="button" onClick={() => setShowIdentity(false)} className={cx(btnGhost, "flex-1 justify-center sm:flex-none")}>
                Done — back to chat
              </button>
            ) : null}
          </div>
          {!canSendCode ? (
            <p className="text-xs text-gray-600">Enter both your tracking ID and parcel phone number to send the SMS code.</p>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {quick.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => send(q)}
            disabled={busy}
            className={`inline-flex min-h-11 items-center rounded-full bg-white px-4 py-2 text-sm font-semibold text-gray-700 ring-1 ring-inset ring-gray-300 transition hover:ring-macra-charcoal disabled:opacity-60 ${FOCUS_RING}`}
          >
            {q}
          </button>
        ))}
      </div>

      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Assistant conversation"
        className="h-[48dvh] space-y-2 overflow-y-auto rounded-xl border border-gray-200 bg-white p-3"
      >
        {messages.map((message) => (
          <div
            key={message.id}
            className={cx(
              "max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
              message.role === "user"
                ? "ml-auto bg-gray-800 text-white"
                : "border border-gray-200 bg-gray-50 text-gray-800"
            )}
          >
            {message.text}
          </div>
        ))}
        {busy ? (
          <p className="flex items-center gap-2 px-1 text-sm text-gray-600" role="status">
            <Loader2 className="h-4 w-4 animate-spin text-macra-red" aria-hidden="true" /> Thinking…
          </p>
        ) : null}
      </div>

      <form
        className="sticky bottom-0 -mx-1 bg-gray-100 px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="assistant-message">Type your message</label>
          <input
            id="assistant-message"
            className={cx(inputCls, "flex-1")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={language === "ny" ? "Lembani uthenga wanu…" : "Type your message…"}
            enterKeyHint="send"
          />
          <button type="submit" disabled={busy || !input.trim()} className={cx(btnPrimary, "shrink-0 justify-center")} aria-label="Send message">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <SendHorizonal className="h-4 w-4" aria-hidden="true" />}
            Send
          </button>
        </div>
        {!trackingToken && !otp ? (
          <p className="mt-1.5 text-xs text-gray-600">
            Tip: parcel details stay hidden until your phone is verified above. You can still say hello here.
          </p>
        ) : null}
      </form>
    </div>
  );
}
