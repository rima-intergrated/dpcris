import crypto from "crypto";
import { env } from "../config/env.js";
import { handleChatMessage } from "./chatbot.service.js";
import { extractTrackingId } from "./tracking.service.js";

/**
 * Non-app consumer channels (Layer 4 — Connect): USSD + WhatsApp adapters in
 * front of the SAME identity-verified chatbot used by the PWA/native app.
 *
 * The security model does not change across channels: no parcel detail is
 * revealed until the caller proves ownership of the parcel's phone number
 * via the OTP issued by `handleChatMessage` (tracking ID -> phone -> OTP).
 * These adapters only translate channel-specific session mechanics:
 *  - USSD: the gateway resends the full accumulated input history as
 *    `text` ("1*MW-…*+265…*123456"), so state is derived from depth.
 *  - WhatsApp: messages arrive one at a time, so conversational state
 *    (trackingId / phone / trackingToken) is kept in a short-lived
 *    in-process session store (TTL matches the 30-minute tracking token;
 *    move to Redis with the shared rate-limit store in production).
 */

const USSD_MAX_LENGTH = 182; // Africa's Talking / most gateways cap USSD at 182 chars.

export function truncateUssd(text, max = USSD_MAX_LENGTH) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

export function parseUssdText(text) {
  if (!text) return [];
  return String(text).split("*").map((part) => part.trim()).filter(Boolean);
}

function ussdParcelSummary(parcel) {
  const parts = [
    `${parcel.trackingId}: ${String(parcel.currentStatus).replaceAll("_", " ")}`,
    `${parcel.originDistrict} to ${parcel.destinationDistrict}`,
  ];
  if (parcel.slaStatus === "DELAYED") parts.push("DELAYED");
  if (parcel.expectedDeliveryAt) {
    parts.push(`Expected ${new Date(parcel.expectedDeliveryAt).toLocaleDateString("en-GB")}`);
  }
  return parts.join(" · ");
}

/**
 * Handle one USSD request. `deps.chat` / `deps.webBaseUrl` are injectable
 * for unit tests. Returns the full response body including the CON/END
 * prefix the gateway expects.
 */
export async function handleUssd({ phoneNumber, text } = {}, deps = {}) {
  const chat = deps.chat || handleChatMessage;
  const webBaseUrl = deps.webBaseUrl || env.webBaseUrl;
  const segments = parseUssdText(text);

  if (segments.length === 0) {
    return "CON Welcome to DPCRIS parcel tracking\n1. Track a parcel\n2. Help & complaints";
  }

  const [choice] = segments;
  if (choice === "2") {
    return truncateUssd(
      `END Complaints: sign in at ${webBaseUrl}/consumer/complaints to lodge one with photo evidence. You get a reference number instantly.`
    );
  }
  if (choice !== "1") {
    return "CON Invalid choice.\n1. Track a parcel\n2. Help & complaints";
  }

  if (segments.length === 1) {
    return "CON Enter tracking ID (e.g. MW-MPS-2026-000001):";
  }
  const trackingId = segments[1].toUpperCase();

  if (segments.length === 2) {
    return truncateUssd(`CON Enter the phone number on parcel ${trackingId} (sender or receiver):`);
  }
  const phone = segments[2];

  if (segments.length === 3) {
    // Issue the OTP (chatbot only issues when the phone matches the parcel).
    const result = await chat({ message: "Track my parcel", trackingId, phone });
    if (result.otpRequired) return `CON ${truncateUssd(result.reply)}`;
    return `END ${truncateUssd(result.reply)}`;
  }

  // segments[3] is the 6-digit SMS code.
  const result = await chat({
    message: "Has it arrived?",
    trackingId,
    phone,
    otpCode: segments[3],
  });
  if (result.verified && result.parcel) {
    return `END ${truncateUssd(ussdParcelSummary(result.parcel))}`;
  }
  return `END ${truncateUssd(result.reply)}`;
}

// ---- WhatsApp ----

/** Tiny TTL session store for WhatsApp conversations (one per sender). */
export class ChannelSessionStore {
  constructor(ttlMs = 30 * 60 * 1000) {
    this.ttlMs = ttlMs;
    this.sessions = new Map();
  }

  get(key) {
    const entry = this.sessions.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.sessions.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key, value) {
    this.sessions.set(key, { value, expiresAt: Date.now() + this.ttlMs });
    return value;
  }

  clear(key) {
    this.sessions.delete(key);
  }
}

export const whatsappSessions = new ChannelSessionStore();

/** Extract text messages from a WhatsApp Cloud API webhook payload. */
export function extractWhatsAppMessages(payload) {
  const messages = [];
  for (const entry of payload?.entry || []) {
    for (const change of entry.changes || []) {
      for (const message of change.value?.messages || []) {
        const text = message.text?.body;
        if (message.from && typeof text === "string" && text.trim()) {
          messages.push({ from: String(message.from), text: text.trim(), id: message.id || null });
        }
      }
    }
  }
  return messages;
}

/** Verify the `x-hub-signature-256` HMAC of a WhatsApp webhook body. */
export function verifyWhatsAppSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret || !rawBody || !signatureHeader) return false;
  const expected = `sha256=${crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
  const candidate = String(signatureHeader);
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(expected));
}

/**
 * Send a WhatsApp text message. Live mode calls the Meta Cloud API when
 * WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID are configured; otherwise
 * the message is logged (mock dispatcher, mirroring notification.service.js)
 * so the pilot can run end-to-end without Meta credentials.
 */
export async function sendWhatsAppText(to, text) {
  if (env.whatsappAccessToken && env.whatsappPhoneNumberId) {
    const res = await fetch(
      `https://graph.facebook.com/${env.whatsappApiVersion}/${env.whatsappPhoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.whatsappAccessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { body: String(text).slice(0, 4000) },
        }),
      }
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`WhatsApp API ${res.status}: ${detail.slice(0, 200)}`);
    }
    const data = await res.json().catch(() => ({}));
    return { mode: "live", ok: true, messageId: data.messages?.[0]?.id || null };
  }
  if (env.nodeEnv !== "production") {
    console.log(`[whatsapp:mock] -> ${to}: ${String(text).slice(0, 160)}`);
  }
  return { mode: "mock", ok: true };
}

const PHONE_LIKE = /^[+0-9][0-9\s-]*$/;
const OTP_LIKE = /^\d{6}$/;

function isPhoneLike(text) {
  const digits = String(text).replace(/\D/g, "");
  return PHONE_LIKE.test(text.trim()) && digits.length >= 9 && digits.length <= 15;
}

/**
 * Handle one incoming WhatsApp message: advance the sender's session through
 * tracking ID -> phone -> OTP using the shared chatbot, persist any minted
 * tracking token server-side (never echoed to the channel), then reply.
 */
export async function handleWhatsAppMessage({ from, text }, deps = {}) {
  const chat = deps.chat || handleChatMessage;
  const store = deps.store || whatsappSessions;
  const send = deps.send || sendWhatsAppText;
  const key = String(from);
  const session = store.get(key) || { stage: "new", language: "en" };
  const trimmed = String(text ?? "").trim();

  const extracted = extractTrackingId(trimmed);
  if (extracted) session.trackingId = extracted;

  let result;
  if (OTP_LIKE.test(trimmed) && session.trackingId && session.phone && !session.trackingToken) {
    result = await chat({
      message: trimmed,
      trackingId: session.trackingId,
      phone: session.phone,
      otpCode: trimmed,
      language: session.language,
    });
  } else if (isPhoneLike(trimmed) && session.trackingId && !session.trackingToken) {
    session.phone = trimmed;
    result = await chat({
      message: "Track my parcel",
      trackingId: session.trackingId,
      phone: session.phone,
      language: session.language,
    });
  } else {
    result = await chat({
      message: trimmed,
      trackingId: session.trackingId,
      phone: session.trackingToken ? undefined : session.phone,
      trackingToken: session.trackingToken,
      language: session.language,
    });
  }

  if (result.session?.trackingId) session.trackingId = result.session.trackingId;
  if (result.language) session.language = result.language;
  if (result.trackingToken) {
    session.trackingToken = result.trackingToken;
    session.stage = "verified";
  } else if (result.otpRequired) {
    session.stage = session.phone ? "awaiting_otp" : "awaiting_phone";
  }
  store.set(key, session);

  const delivery = await send(key, result.reply);
  return {
    reply: result.reply,
    verified: Boolean(result.verified),
    // Token-free session view — safe to log/return; the token itself stays server-side.
    session: { trackingId: session.trackingId || null, stage: session.stage },
    delivery,
  };
}
