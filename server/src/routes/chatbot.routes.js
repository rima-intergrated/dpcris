import { Router } from "express";
import { validate } from "../middleware/validate.js";
import { publicTrackingLimiter } from "../middleware/rateLimits.js";
import { chatbotMessageValidators } from "../validators/tracking.validators.js";
import { sendChatMessage } from "../controllers/chatbot.controller.js";

const router = Router();
router.use(publicTrackingLimiter);
router.post("/message", chatbotMessageValidators, validate, sendChatMessage);

export default router;
