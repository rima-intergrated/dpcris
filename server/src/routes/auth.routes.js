import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  loginValidators,
  mfaVerifyValidators,
  refreshValidators,
  registerValidators,
} from "../validators/auth.validators.js";
import {
  login,
  logout,
  me,
  refreshToken,
  registerConsumer,
  verifyMfa,
} from "../controllers/auth.controller.js";

const router = Router();

router.post("/login", loginValidators, validate, login);
router.post("/mfa/verify", mfaVerifyValidators, validate, verifyMfa);
router.post("/refresh", refreshValidators, validate, refreshToken);
router.post("/register", registerValidators, validate, registerConsumer);
router.get("/me", requireAuth, me);
router.post("/logout", requireAuth, logout);

export default router;

