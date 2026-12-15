import { asyncHandler } from "../utils/asyncHandler.js";
import { handleChatMessage } from "../services/chatbot.service.js";

/**
 * POST /api/v1/chatbot/message
 * Body: { message, trackingId?, phone?, otpCode?, trackingToken? }
 * The bot asks for tracking ID -> phone -> OTP before revealing anything,
 * then answers status questions for the verified parcel only.
 */
export const sendChatMessage = asyncHandler(async (req, res) => {
  const result = await handleChatMessage({
    message: req.body.message,
    trackingId: req.body.trackingId,
    phone: req.body.phone,
    otpCode: req.body.otpCode,
    trackingToken: req.body.trackingToken,
    language: req.body.language,
  });
  res.json(result);
});
