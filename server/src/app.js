import express from "express";
import helmet from "helmet";
import cors from "cors";
import morgan from "morgan";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
import { env } from "./config/env.js";
import { globalLimiter, authLimiter } from "./middleware/rateLimits.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import authRoutes from "./routes/auth.routes.js";
import usersRoutes from "./routes/users.routes.js";
import rolesRoutes from "./routes/roles.routes.js";
import notificationsRoutes from "./routes/notifications.routes.js";
import operatorsRoutes from "./routes/operators.routes.js";
import operatorApplicationsRoutes from "./routes/operatorApplications.routes.js";
import parcelsRoutes from "./routes/parcels.routes.js";
import tariffsRoutes from "./routes/tariffs.routes.js";
import slaRoutes from "./routes/sla.routes.js";
import ingestRoutes from "./routes/ingest.routes.js";
import auditRoutes from "./routes/audit.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import guardrailsRoutes from "./routes/guardrails.routes.js";
import complaintsRoutes from "./routes/complaints.routes.js";
import trackingRoutes from "./routes/tracking.routes.js";
import chatbotRoutes from "./routes/chatbot.routes.js";
import channelsRoutes from "./routes/channels.routes.js";
import adminRoutes from "./routes/admin.routes.js";

const app = express();

app.set("trust proxy", 1);
app.use(helmet());

const corsOrigins = env.corsOrigin.split(",").map((origin) => origin.trim()).filter(Boolean);
app.use(cors({ origin: corsOrigins, credentials: true }));
// Raw body is retained for the WhatsApp webhook HMAC check.
app.use(express.json({ limit: "200kb", verify: (req, res, buf) => { req.rawBody = buf; } }));
// USSD gateways post form-encoded fields (sessionId/phoneNumber/text).
app.use(express.urlencoded({ extended: true, limit: "200kb" }));
// Raw CSV body support for the Layer 3 bulk importer (text/csv clients).
app.use(express.text({ type: ["text/csv", "text/plain"], limit: "2mb" }));
if (env.nodeEnv === "development") app.use(morgan("dev"));

if (env.nodeEnv === "production") {
  app.use((req, res, next) => {
    const proto = req.headers["x-forwarded-proto"] || (req.secure ? "https" : "http");
    if (proto !== "https") {
      return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    }
    next();
  });
}

app.use("/api", globalLimiter);

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    service: "dpcris-api",
    time: new Date().toISOString(),
    environment: env.nodeEnv,
  });
});
app.get("/api/v1/health", (req, res) => {
  res.json({
    status: "ok",
    service: "dpcris-api",
    version: "v1",
    time: new Date().toISOString(),
    environment: env.nodeEnv,
  });
});

// OpenAPI docs — MACRA branding: red shades (#FE0002/#C40002), neutral grays (ink #212121), white, Inter.
const swaggerCustomCss = `
  @import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap");
  .swagger-ui, .swagger-ui .info li, .swagger-ui .info p, .swagger-ui .info table,
  .swagger-ui .opblock .opblock-summary-operation-id, .swagger-ui .opblock .opblock-summary-path,
  .swagger-ui .opblock .opblock-summary-description, .swagger-ui .btn, .swagger-ui select,
  .swagger-ui input, .swagger-ui textarea, .swagger-ui .parameter__name, .swagger-ui .parameter__type {
    font-family: "Inter", system-ui, "Segoe UI", Roboto, sans-serif !important;
  }
  .swagger-ui .topbar { background: #212121; padding: 12px 0; }
  .swagger-ui .topbar .topbar-wrapper { color: #FFFFFF; }
  .swagger-ui .topbar .link { border-bottom-color: #FE0002; }
  .swagger-ui .info .title { color: #212121; }
  .swagger-ui a { color: #FE0002; }
  .swagger-ui .btn.execute { background: #FE0002; border-color: #FE0002; color: #FFFFFF; }
  .swagger-ui .btn.execute:hover { background: #C40002; border-color: #C40002; }
  .swagger-ui .opblock.opblock-get .opblock-summary-method { background: #424242; }
  .swagger-ui .opblock.opblock-post .opblock-summary-method { background: #FE0002; }
  .swagger-ui .opblock.opblock-patch .opblock-summary-method { background: #FE0002; border-color: #FE0002; }
  .swagger-ui .opblock.opblock-delete .opblock-summary-method { background: #FE0002; border-color: #FE0002; }
  .swagger-ui .opblock.opblock-put .opblock-summary-method { background: #424242; }
  .swagger-ui .btn.authorize { color: #FE0002; border-color: #FE0002; }
  .swagger-ui .btn.authorize svg { fill: #FE0002; }
  .swagger-ui .response .response-col_status { color: #212121; }
`;
try {
  // Resolve relative to this module (not process.cwd) so it works both from
  // server/ locally and inside the Vercel function bundle.
  const specPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "docs", "openapi.yaml");
  if (fs.existsSync(specPath)) {
    const spec = YAML.parse(fs.readFileSync(specPath, "utf8"));
    app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(spec, { customCss: swaggerCustomCss }));
  }
} catch (err) {
  console.warn("[docs] OpenAPI not loaded:", err.message);
}

// Layer 2 & 3 — versioned API
app.use("/api/v1/auth", authLimiter, authRoutes);
app.use("/api/v1/users", usersRoutes);
app.use("/api/v1/roles", rolesRoutes);
app.use("/api/v1/notifications", notificationsRoutes);
app.use("/api/v1/operators", operatorsRoutes);
// Public operator applications are auth-shaped traffic: stricter limiter applies.
app.use("/api/v1/operator-applications", authLimiter, operatorApplicationsRoutes);
app.use("/api/v1/parcels", parcelsRoutes);
app.use("/api/v1/tariffs", tariffsRoutes);
app.use("/api/v1/service-standards", slaRoutes);
app.use("/api/v1/ingest", ingestRoutes);
app.use("/api/v1/audit-logs", auditRoutes);
app.use("/api/v1/dashboard", dashboardRoutes);
app.use("/api/v1/guardrails/actions", guardrailsRoutes);
app.use("/api/v1/complaints", complaintsRoutes);
app.use("/api/v1/tracking", trackingRoutes);
app.use("/api/v1/chatbot", chatbotRoutes);
app.use("/api/v1/channels", channelsRoutes);
app.use("/api/v1/admin", adminRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
