import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  forgotPasswordValidators,
  loginValidators,
  mfaVerifyValidators,
  refreshValidators,
  registerValidators,
  setPasswordValidators,
} from "../validators/auth.validators.js";
import {
  acceptInvite,
  forgotPassword,
  login,
  logout,
  me,
  refreshToken,
  registerConsumer,
  resetPassword,
  verifyMfa,
} from "../controllers/auth.controller.js";

const router = Router();

router.post("/login", loginValidators, validate, login);
router.post("/mfa/verify", mfaVerifyValidators, validate, verifyMfa);
router.post("/refresh", refreshValidators, validate, refreshToken);
router.post("/register", registerValidators, validate, registerConsumer);
router.post("/accept-invite", setPasswordValidators, validate, acceptInvite);
router.post("/reset-password", setPasswordValidators, validate, resetPassword);
router.post("/forgot-password", forgotPasswordValidators, validate, forgotPassword);
router.get("/me", requireAuth, me);
router.post("/logout", requireAuth, logout);

export default router;

