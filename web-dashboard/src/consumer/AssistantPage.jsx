import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, SendHorizonal } from "lucide-react";
import { consumerApi, getTrackingToken, setTrackingToken } from "../services/consumerApi";
import { apiErrorMessage } from "../services/api";
import { Badge, btnPrimary, inputCls } from "../components/ui";
import { cx } from "../utils/format";

const QUICK_EN = ["Where is my parcel?", "Has it arrived?", "Has it been delayed?"];
const QUICK_NY = ["Phukusi langa lili kuti?", "Kodi phukusi langa lafika?", "Kodi lachedwa?"];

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
  const scrollRef = useRef(null);

  useEffect(() => {
    const initial = String(searchParams.get("trackingId") || "").toUpperCase();
    if (initial) setTrackingId(initial);
  }, [searchParams]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const push = (role, text) =>
    setMessages((current) => [...current, { id: `${Date.now()}-${Math.random()}`, role, text }]);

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
      if (data.devOtp) setDevOtp(data.devOtp);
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

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-xl font-extrabold text-gray-900">Tracking assistant</h2>
        <p className="mt-1 text-sm text-gray-500">
          English · Chichewa — verification required before parcel details are shared.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setLanguage("en")}
          className={cx("rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset", language === "en" ? "bg-macra-red text-white ring-macra-red" : "bg-white text-gray-600 ring-gray-300")}
        >
          English
        </button>
        <button
          type="button"
          onClick={() => setLanguage("ny")}
          className={cx("rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset", language === "ny" ? "bg-macra-red text-white ring-macra-red" : "bg-white text-gray-600 ring-gray-300")}
        >
          Chichewa
        </button>
        {trackingToken ? <Badge tone="ink">✓ Verified session</Badge> : null}
      </div>

      <div className="grid gap-2 sm:grid-cols-[1.4fr_1fr]">
        <input
          className={cx(inputCls, "uppercase")}
          value={trackingId}
          onChange={(e) => setTrackingId(e.target.value.toUpperCase())}
          placeholder="Tracking ID MW-…"
        />
        <input
          className={inputCls}
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone +265…"
          autoComplete="tel"
        />
      </div>
      <input
        className={cx(inputCls, "text-center tracking-[0.3em]")}
        value={otp}
        inputMode="numeric"
        maxLength={6}
        onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
        placeholder={devOtp ? `SMS code (demo: ${devOtp})` : "SMS verification code (6 digits)"}
        autoComplete="one-time-code"
      />

      <div className="flex flex-wrap gap-2">
        {quick.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => send(q)}
            disabled={busy}
            className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 ring-1 ring-inset ring-gray-300 transition hover:ring-macra-red"
          >
            {q}
          </button>
        ))}
      </div>

      <div ref={scrollRef} className="max-h-[50vh] space-y-2 overflow-y-auto rounded-xl border border-gray-200 bg-white p-3">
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
          <p className="flex items-center gap-2 px-1 text-xs text-gray-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-macra-red" /> Thinking…
          </p>
        ) : null}
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          className={cx(inputCls, "flex-1")}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={language === "ny" ? "Lembani uthenga wanu…" : "Type your message…"}
        />
        <button type="submit" disabled={busy || !input.trim()} className={cx(btnPrimary, "justify-center")}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizonal className="h-4 w-4" />}
          Send
        </button>
      </form>
    </div>
  );
}
