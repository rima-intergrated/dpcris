import { ApiError } from "../utils/ApiError.js";
import {
  buildVerifiedTrackingView,
  extractTrackingId,
  findParcelByTrackingId,
  issueTrackingOtp,
  matchPhoneRole,
  signTrackingToken,
  verifyTrackingOtp,
  verifyTrackingToken,
} from "./tracking.service.js";

/**
 * Identity-verified tracking chatbot (Layer 4).
 *
 * Deterministic rule engine first (strict guardrails): the bot NEVER reveals
 * parcel details until the caller proves ownership of the parcel's phone
 * number via OTP (or presents a valid tracking token). An LLM provider may
 * optionally polish general chit-chat when AI_MODE=llm, but every parcel
 * fact in replies comes from the verified parcel record joined below.
 *
 * Languages: English + basic Chichewa (nyanja), detected by keyword scoring.
 */

const NY_WORDS = [
  "moni", "zikomo", "pepani", "phukusi", "lafika", "lili", "kuti", "lachedwa",
  "chedwa", "landusa", "ndili", "ndabwera", "mwabwera", "tama", "tsiku",
  "chonde", "inde", "ayi", "posachedwa", "m'njira", "landiridwa", "latumiza",
  "dandaulo", "ndilindandaula", "wofuna", "thandizo", "munthu", "apemphe",
];

const STATUS_NY = {
  REGISTERED: "lakebedwa (registered)",
  DISPATCHED: "latumizidwa (dispatched)",
  IN_TRANSIT: "lili m'njira (in transit)",
  ARRIVED: "lafika (arrived)",
  COLLECTED: "landiridwa (collected)",
  RETURNED: "abweretsedwa (returned)",
  CANCELLED: "wathetsedwa (cancelled)",
};

const STATUS_EN = {
  REGISTERED: "REGISTERED",
  DISPATCHED: "DISPATCHED",
  IN_TRANSIT: "IN TRANSIT",
  ARRIVED: "ARRIVED at destination",
  COLLECTED: "COLLECTED / delivered",
  RETURNED: "RETURNED",
  CANCELLED: "CANCELLED",
};

export function detectLanguage(text) {
  const normalizedText = String(text ?? "").toLowerCase();
  let score = 0;
  for (const nyWord of NY_WORDS) if (normalizedText.includes(nyWord)) score += 1;
  return score > 0 ? "ny" : "en";
}

export function detectIntent(text) {
  const normalizedText = String(text ?? "").toLowerCase().trim();
  // Substantive questions win over greetings ("Moni, phukusi langa lafika?"
  // is an arrival question, not small talk).
  if (/complain|dandaulo|ndandaula|problem|issue|wrong/.test(normalizedText)) return "complaint_help";
  if (/delay|late|chedwa|lachedwa|overdue/.test(normalizedText)) return "delayed_question";
  if (/arriv|lafika|fika|delivered|collected|landil/.test(normalizedText)) return "arrived_question";
  if (/where|status|track|kuti|ili|progress|update/.test(normalizedText)) return "status_query";
  if (/human|officer|agent|person|munthu weniweni/.test(normalizedText)) return "human";
  if (/\b(hi|hello|hey|good (morning|afternoon|evening))\b/.test(normalizedText) || normalizedText.startsWith("moni") || normalizedText.includes("mwazuka")) return "greeting";
  if (/thank|thanks|zikomo|tawonga/.test(normalizedText)) return "thanks";
  return "general";
}

const formatDateTime = (date) =>
  date ? new Date(date).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

function statusSentence(parcel, language, intent) {
  const statusWord = language === "ny" ? STATUS_NY[parcel.currentStatus] || parcel.currentStatus : STATUS_EN[parcel.currentStatus] || parcel.currentStatus;
  const route = `${parcel.originDistrict} to ${parcel.destinationDistrict}`;
  const slaNote = parcel.slaStatus === "DELAYED"
    ? (language === "ny" ? "· lachedwa polemba nthawi yake (delayed)" : "· currently DELAYED against its service standard")
    : parcel.slaStatus === "AT_RISK"
      ? (language === "ny" ? "· ili pangozi yochedwa (at risk of delay)" : "· AT RISK of delay")
      : "";
  if (language === "ny") {
    let base = `Phukusi lanu ${parcel.trackingId} (${parcel.serviceType}, ${route}) pakali pano lili ${statusWord}${slaNote}.`;
    if (intent === "arrived_question") {
      base += parcel.currentStatus === "ARRIVED" || parcel.currentStatus === "COLLECTED"
        ? " Inde, phukusi lafika."
        : " Ayi, phukusi silinabebe lafika â€” likupitirira ulendo wake.";
    }
    if (parcel.expectedDeliveryAt) base += ` Kuyembekezeka kulandiridwa pafupi pa ${formatDateTime(parcel.expectedDeliveryAt)}.`;
    return base;
  }
  let base = `Parcel ${parcel.trackingId} (${parcel.serviceType}, ${route}) is currently ${statusWord}${slaNote}.`;
  if (intent === "arrived_question") {
    base += parcel.currentStatus === "ARRIVED" || parcel.currentStatus === "COLLECTED"
      ? " Yes â€” it has arrived."
      : " Not yet â€” it is still on its way.";
  }
  if (parcel.expectedDeliveryAt) base += ` Expected delivery: ${formatDateTime(parcel.expectedDeliveryAt)}.`;
  return base;
}

const TEMPLATES = {
  en: {
    greeting: "Moni! I'm the DPCRIS tracking assistant. I can check your parcel status â€” please share your tracking ID (format MW-XXX-2026-000000-X).",
    thanks: "You're welcome! Zikomo. Is there anything else about your parcel I can help with?",
    human: "For anything beyond tracking, a MACRA officer can help via the depot or the complaints section in the consumer app. Please lodge a formal complaint there so evidence can be attached.",
    complaint_help: "You can lodge a formal complaint in the consumer app (Complaints tab) â€” choose Delay, Loss, Damage, Overcharge or Misconduct and attach photos/documents if you have them. A reference number is issued instantly.",
    ask_tracking: "To check a parcel I need its tracking ID (format MW-XXX-2026-000000-X), printed on your receipt/QR label.",
    ask_phone: (tid) => `Before I share details for ${tid}, please confirm the phone number used for this parcel (sender or receiver) so I can send a one-time verification code.`,
    otp_sent: "I've sent a 6-digit verification code to that phone number (simulated SMS). Please reply with the code to continue.",
    otp_invalid: "That code didn't match. Please check and try again, or ask for a new code.",
    otp_verified: "Thank you â€” phone verified. ",
    not_found: "I couldn't find a parcel with that tracking ID. Please double-check the ID on your receipt.",
    phone_mismatch: "That phone number doesn't match the number on file for this parcel, so I can't send a code to it. Please use the sender or receiver number from the receipt.",
    fallback: "I can help track parcels, confirm if a parcel has arrived, or explain delays. Please share your tracking ID (MW-XXX-2026-000000-X) to begin.",
  },
  ny: {
    greeting: "Moni! Ndiine wothandizira wa DPCRIS. Ndingathe kufufuza momwe phukusi lanu lilili â€” chonde ndipatseni nambala yotsatira ya phukusi (MW-XXX-2026-000000-X).",
    thanks: "Zikomo! Kodi pali china chake chake chothandiza pa phukusi lanu?",
    human: "Pa zinthu zina kuposera kutsatira phukusi, officer wa MACRA angakuthandizeni pa depo kapena mu gawo la madandaulo mu app ya ogwirizitsa. Chonde ikani dandaulo lanu kumeneko kuti umboni uwonjezedwe.",
    complaint_help: "Mungathe kuika dandaulo mu app ya ogwirizitsa (tab ya Madandaulo) â€” sankhani Pochedwa, Kotayika, Kowonongeka, Kulipiritsa modabwitsa kapena Khalidwe loipa, ndikuphatikiza zithunzi/mapepala ngati muli nawo. Nambala ya chidziwitso imaperekedwa mwamsanga.",
    ask_tracking: "Kuti ndifufuze phukusi, ndikufuna nambala yotsatira ya phukusi (MW-XXX-2026-000000-X), yolembedwa pa risiti/QR label yanu.",
    ask_phone: (tid) => `Ndisanapereke zambiri za ${tid}, chonde tsimikizani nambala ya foni yomwe imagwiritsidwa ntchito pa phukusi ili (ya wotumiza kapena wolandira) kuti nditumize nambala yotsimikizira kangapo.`,
    otp_sent: "Ndatumiza nambala yotsimikizira ya nambala 6 ku foni imeneyo (SMS yoyeserera). Chonde yang'anani ndikuyankha ndi nambala imeneyo.",
    otp_invalid: "Nambala imeneyo sindinaipeze. Chonde yang'anani bwino ndikuyesanso, kapena pemphani nambala yatsopano.",
    otp_verified: "Zikomo â€” foni yatsimikiziridwa. ",
    not_found: "Sinapeze phukusi ndi nambala yotsatirira imeneyo. Chonde yang'anani bwino ID pa risiti yanu.",
    phone_mismatch: "Nambala ya foni imeneyo sikugwirizana ndi yomwe ili pa fayilo ya phukusi ili, kotero sindingatume nambala kumeneko. Chonde gwiritsani ntchito nambala ya wotumiza kapena wolandira yochokera pa risiti.",
    fallback: "Ndingakuthandizeni kutsatira phukusi, kutsimikiza ngati phukusi lafika, kapena kufotokoza pochedwa. Chonde ndipatseni nambala yanu yotsatira (MW-XXX-2026-000000-X).",
  },
};

/**
 * Handle one chat turn. Identity gate:
 *  - valid trackingToken  -> answer from verified parcel
 *  - otpCode supplied     -> verify then answer + mint token
 *  - phone supplied       -> issue OTP (only if phone matches parcel)
 *  - neither              -> ask (trackingId -> phone -> OTP), revealing nothing
 */
export async function handleChatMessage({ message, trackingId, phone, otpCode, trackingToken, language: preferredLanguage }) {
  const text = String(message ?? "");
  const language = preferredLanguage === "ny" || preferredLanguage === "en" ? preferredLanguage : detectLanguage(text);
  const intent = detectIntent(text);
  const templates = TEMPLATES[language];
  const session = {
    trackingId: trackingId ? String(trackingId).toUpperCase() : extractTrackingId(text),
    phone: phone || undefined,
  };
  // A valid tracking token identifies the parcel even when the follow-up
  // message ("Has it arrived?") contains no tracking ID.
  if (!session.trackingId && trackingToken) {
    try {
      session.trackingId = verifyTrackingToken(trackingToken).trackingId;
    } catch {
      /* invalid token -> falls through to ask-tracking / re-verify flow */
    }
  }

  const reply = (body, extra = {}) => ({
    reply: body,
    language,
    intent,
    session: { ...session, ...(extra.session || {}) },
    ...(extra.trackingToken ? { trackingToken: extra.trackingToken } : {}),
    ...(extra.otpRequired !== undefined ? { otpRequired: extra.otpRequired } : {}),
    ...(extra.devOtp ? { devOtp: extra.devOtp } : {}),
    ...(extra.parcel ? { parcel: extra.parcel } : {}),
    ...(extra.verified !== undefined ? { verified: extra.verified } : {}),
  });

  if (intent === "greeting" && !session.trackingId) return reply(templates.greeting);
  if (intent === "thanks" && !session.trackingId) return reply(templates.thanks);
  if (intent === "human" && !session.trackingId) return reply(templates.human);
  if (intent === "complaint_help" && !session.trackingId) return reply(templates.complaint_help);

  if (!session.trackingId) {
    return reply(intent === "greeting" ? templates.greeting : templates.ask_tracking);
  }

  const parcel = await findParcelByTrackingId(session.trackingId);
  if (!parcel) return reply(templates.not_found, { verified: false });

  // Already verified via tracking token?
  if (trackingToken) {
    try {
      const payload = verifyTrackingToken(trackingToken);
      if (payload.trackingId === parcel.trackingId) {
        const view = await buildVerifiedTrackingView(parcel, { matchedRole: "receiver" });
        return reply(statusSentence(parcel, language, intent), { trackingToken, verified: true, parcel: view });
      }
    } catch {
      // fall through to re-verification asks
    }
  }

  // OTP code supplied -> verify, then answer.
  if (otpCode) {
    if (!phone) return reply(templates.ask_phone(parcel.trackingId), { otpRequired: true, verified: false });
    const role = matchPhoneRole(parcel, phone);
    if (!role) return reply(templates.phone_mismatch, { verified: false });
    try {
      await verifyTrackingOtp(parcel, phone, otpCode);
    } catch (err) {
      if (err instanceof ApiError) return reply(templates.otp_invalid, { otpRequired: true, verified: false });
      throw err;
    }
    const token = signTrackingToken(parcel);
    const view = await buildVerifiedTrackingView(parcel, { matchedRole: role });
    return reply(templates.otp_verified + statusSentence(parcel, language, intent), {
      trackingToken: token,
      verified: true,
      parcel: view,
    });
  }

  // Phone supplied -> issue OTP if it matches the parcel.
  if (phone) {
    const role = matchPhoneRole(parcel, phone);
    if (!role) return reply(templates.phone_mismatch, { verified: false });
    const issued = await issueTrackingOtp(parcel, phone);
    return reply(templates.otp_sent, { otpRequired: true, verified: false, devOtp: issued.devCode });
  }

  return reply(templates.ask_phone(parcel.trackingId), { otpRequired: true, verified: false });
}

export { statusSentence as __statusSentenceForTests };



