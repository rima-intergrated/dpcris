import { Router } from "express";
import { env } from "../config/env.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { publicTrackingLimiter } from "../middleware/rateLimits.js";
import {
  extractWhatsAppMessages,
  handleUssd,
  handleWhatsAppMessage,
  verifyWhatsAppSignature,
} from "../services/channel.service.js";

/**
 * Consumer channel adapters (Layer 4): USSD + WhatsApp in front of the same
 * OTP-gated tracking chatbot served to the consumer PWA.
 *
 *  POST /channels/ussd      gateway form (sessionId/phoneNumber/text/serviceCode,
 *                           or Twilio-style From/Body) -> text/plain CON…/END…
 *  GET  /channels/whatsapp  Meta webhook verification handshake
 *  POST /channels/whatsapp  incoming messages -> chatbot replies (HMAC-verified
 *                           when WHATSAPP_APP_SECRET is configured)
 */
const router = Router();
router.use(publicTrackingLimiter);

router.post(
  "/ussd",
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const phoneNumber = body.phoneNumber || body.From || body.from || "";
    const text = body.text ?? body.Body ?? body.body ?? "";
    const reply = await handleUssd({ phoneNumber, sessionId: body.sessionId || body.SessionSid || "", text });
    res.type("text/plain").send(reply);
  })
);

router.get(
  "/whatsapp",
  asyncHandler(async (req, res) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];
    if (!env.whatsappVerifyToken) {
      throw new ApiError(503, "WhatsApp webhook is not configured (set WHATSAPP_VERIFY_TOKEN)");
    }
    if (mode === "subscribe" && token === env.whatsappVerifyToken && challenge) {
      return res.status(200).send(String(challenge));
    }
    throw new ApiError(403, "WhatsApp webhook verification failed");
  })
);

router.post(
  "/whatsapp",
  asyncHandler(async (req, res) => {
    if (env.whatsappAppSecret) {
      const signature = req.headers["x-hub-signature-256"];
      if (!verifyWhatsAppSignature(req.rawBody, signature, env.whatsappAppSecret)) {
        throw new ApiError(401, "Invalid WhatsApp webhook signature");
      }
    }
    const messages = extractWhatsAppMessages(req.body);
    const replies = [];
    for (const message of messages) {
      try {
        const outcome = await handleWhatsAppMessage(message);
        replies.push({ to: message.from, stage: outcome.session.stage, delivery: outcome.delivery.mode });
      } catch (err) {
        console.error("[whatsapp] message handling failed:", err.message);
        replies.push({ to: message.from, stage: "error", delivery: "failed" });
      }
    }
    res.json({ status: "received", processed: messages.length, replies });
  })
);

export default router;
