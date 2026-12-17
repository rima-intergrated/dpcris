import "dotenv/config";

const requiredInProd = ["MONGO_URI", "JWT_SECRET", "QR_SIGNING_SECRET"];

function requireEnv(name, fallback = undefined) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    if (process.env.NODE_ENV === "production" && requiredInProd.includes(name)) {
      throw new Error(`Missing required environment variable: ${name}`);
    }
    return fallback;
  }
  return value;
}

export const env = {
  nodeEnv: requireEnv("NODE_ENV", "development"),
  port: Number(requireEnv("PORT", "4000")),
  mongoUri: requireEnv("MONGO_URI", "mongodb://localhost:27017/dpcris"),
  jwtSecret: requireEnv("JWT_SECRET", "dev-only-change-me"),
  // HMAC key for signed QR payloads. Falls back to JWT_SECRET outside production
  // (in production QR_SIGNING_SECRET is required - see requiredInProd).
  qrSigningSecret: requireEnv("QR_SIGNING_SECRET", undefined) || requireEnv("JWT_SECRET", "dev-only-change-me"),
  jwtExpiresIn: requireEnv("JWT_EXPIRES_IN", "1h"),
  jwtRefreshExpiresIn: requireEnv("JWT_REFRESH_EXPIRES_IN", "7d"),
  corsOrigin: requireEnv("CORS_ORIGIN", "http://localhost:5173"),
  // Public web-dashboard origin used in invite/password-reset links.
  // On Vercel, falls back to this deployment's own URL (VERCEL_URL, injected
  // by Vercel) so preview deployments generate working preview links;
  // set WEB_BASE_URL explicitly for a stable production/custom domain.
  webBaseUrl: (
    requireEnv("WEB_BASE_URL", undefined) ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined) ||
    "http://localhost:5173"
  ).replace(/\/+$/, ""),
  inviteTtlHours: Number(requireEnv("INVITE_TTL_HOURS", "72")),
  passwordResetTtlMinutes: Number(requireEnv("PASSWORD_RESET_TTL_MINUTES", "60")),
  apiBaseUrl: requireEnv("API_BASE_URL", "http://localhost:4000"),
  mfaCodeTtlMinutes: Number(requireEnv("MFA_CODE_TTL_MINUTES", "10")),
  piiRetentionDays: Number(requireEnv("PII_RETENTION_DAYS", "365")),
  notificationMode: requireEnv("NOTIFICATION_MODE", "mock"),
  aiMode: requireEnv("AI_MODE", "mock"),
  aiGuardrailsEnabled: requireEnv("AI_GUARDRAILS_ENABLED", "true") === "true",
  // On Vercel the project filesystem is read-only except /tmp (and ephemeral,
  // so complaint evidence still needs object storage in production).
  uploadDir: requireEnv("UPLOAD_DIR", process.env.VERCEL ? "/tmp/dpcris-uploads" : "./uploads"),
  maxUploadMb: Number(requireEnv("MAX_UPLOAD_MB", "10")),
  licensingSyncMode: requireEnv("LICENSING_SYNC_MODE", "mock"),
  // Consumer channels (USSD gateway + WhatsApp Cloud API). Empty = adapters
  // run in mock mode: USSD still works against any gateway, WhatsApp replies
  // are logged instead of sent, and webhook verification is unavailable.
  whatsappVerifyToken: requireEnv("WHATSAPP_VERIFY_TOKEN", undefined),
  whatsappAppSecret: requireEnv("WHATSAPP_APP_SECRET", undefined),
  whatsappAccessToken: requireEnv("WHATSAPP_ACCESS_TOKEN", undefined),
  whatsappPhoneNumberId: requireEnv("WHATSAPP_PHONE_NUMBER_ID", undefined),
  whatsappApiVersion: requireEnv("WHATSAPP_API_VERSION", "v20.0"),
  rateLimitWindowMs: Number(requireEnv("RATE_LIMIT_WINDOW_MS", "900000")),
  rateLimitMax: Number(requireEnv("RATE_LIMIT_MAX", "200")),
};
