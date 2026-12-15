import { MongoMemoryServer } from "mongodb-memory-server";
import fs from "fs/promises";
import path from "path";

/**
 * Integration harness: boots the real Express app against an in-memory
 * MongoDB with a two-tenant Malawian fixture (MPS + Skynet), then exercises
 * it over HTTP. Each test file gets its own harness instance.
 */
export const DEMO_API_KEY = "dpcris_test_skynet_key_0123456789abcdef";

export async function startHarness(label = "integration") {
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri(`dpcris_${label}`);
  process.env.MONGO_URI = uri;
  process.env.NODE_ENV = "development";
  process.env.JWT_SECRET = `test-secret-${label}`;
  const uploadDir = path.resolve(`test/.tmp-${label}`);
  process.env.UPLOAD_DIR = uploadDir;
  await fs.rm(uploadDir, { recursive: true, force: true });

  const mongoose = (await import("mongoose")).default;
  await mongoose.connect(uri);
  const bcrypt = (await import("bcryptjs")).default;
  const pw = await bcrypt.hash("Password123!", 10);

  const models = {
    Operator: (await import("../../src/models/Operator.js")).Operator,
    User: (await import("../../src/models/User.js")).User,
    Tariff: (await import("../../src/models/Tariff.js")).Tariff,
    ServiceStandardRule: (await import("../../src/models/ServiceStandardRule.js")).ServiceStandardRule,
    Parcel: (await import("../../src/models/Parcel.js")).Parcel,
    ParcelEvent: (await import("../../src/models/ParcelEvent.js")).ParcelEvent,
    Complaint: (await import("../../src/models/Complaint.js")).Complaint,
    GuardrailAction: (await import("../../src/models/GuardrailAction.js")).GuardrailAction,
    ApiClient: (await import("../../src/models/ApiClient.js")).ApiClient,
  };
  const { sha256Hash } = await import("../../src/utils/helpers.js");
  const {
    Operator, User, Tariff, ServiceStandardRule, ApiClient,
  } = models;

  const [mps, skynet] = await Operator.insertMany([
    { code: "MPS", name: "Malawi Posts Corporation", licenseNumber: "MACRA-POST-001", licenseStatus: "VALID", licenseExpiresAt: new Date("2027-12-31") },
    { code: "SKYNET", name: "Skynet Courier Malawi", licenseNumber: "MACRA-COUR-014", licenseStatus: "VALID", licenseExpiresAt: new Date("2026-12-31") },
  ]);

  const users = await User.insertMany([
    { email: "officer@macra.mw", fullName: "MACRA Officer", passwordHash: pw, role: "MACRA_OFFICER", mfaEnabled: true },
    { email: "admin@macra.mw", fullName: "MACRA Admin", passwordHash: pw, role: "MACRA_ADMIN", mfaEnabled: true },
    { email: "agent@mps.mw", fullName: "MPS Agent", passwordHash: pw, role: "FIELD_AGENT", operatorId: mps._id },
    { email: "admin@mps.mw", fullName: "MPS Admin", passwordHash: pw, role: "OPERATOR_ADMIN", operatorId: mps._id },
    { email: "admin@skynet.mw", fullName: "Skynet Admin", passwordHash: pw, role: "OPERATOR_ADMIN", operatorId: skynet._id },
    { email: "consumer@example.mw", fullName: "Test Consumer", phone: "+265888000111", passwordHash: pw, role: "CONSUMER" },
  ]);

  await Tariff.insertMany([
    {
      operatorId: mps._id, name: "MPS Standard LLW-BT", serviceType: "STANDARD",
      originZone: "Lilongwe", destinationZone: "Blantyre", weightBand: "0-1kg",
      basePriceMwk: 5000, regulatoryFeeMwk: 250, regulatoryFeePct: 5,
      effectiveFrom: new Date("2025-01-01"), isActive: true,
    },
    {
      operatorId: null, name: "National Standard", serviceType: "STANDARD",
      originZone: "*", destinationZone: "*", weightBand: "0-1kg",
      basePriceMwk: 5500, regulatoryFeeMwk: 275, regulatoryFeePct: 5,
      effectiveFrom: new Date("2025-01-01"), isActive: true,
    },
  ]);
  await ServiceStandardRule.create({
    name: "National Standard", operatorId: null, serviceType: "STANDARD",
    maxTransitHours: 72, atRiskThresholdPct: 80, isActive: true,
    config: { escalateAfterHoursOverdue: 24 },
  });
  await ApiClient.create({
    operatorId: skynet._id, name: "Skynet TMS (test)",
    keyHash: sha256Hash(DEMO_API_KEY), keyPrefix: DEMO_API_KEY.slice(0, 12),
  });

  const app = (await import("../../src/app.js")).default;
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  async function call(method, path, { token, apiKey, body, headers = {} } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(apiKey ? { "x-api-key": apiKey } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, json };
  }

  async function login(email) {
    const first = await call("POST", "/auth/login", { body: { email, password: "Password123!" } });
    if (first.json.mfaRequired) {
      const second = await call("POST", "/auth/mfa/verify", {
        body: { userId: first.json.userId, code: first.json.devCode },
      });
      return second.json.accessToken;
    }
    return first.json.accessToken;
  }

  const tokens = {
    macra: await login("officer@macra.mw"),
    macraAdmin: await login("admin@macra.mw"),
    mpsAgent: await login("agent@mps.mw"),
    mpsAdmin: await login("admin@mps.mw"),
    skynetAdmin: await login("admin@skynet.mw"),
    consumer: await login("consumer@example.mw"),
  };

  const parcelBody = (overrides = {}) => ({
    origin: "Lilongwe Post Office", originDistrict: "Lilongwe",
    destination: "Blantyre Post Office", destinationDistrict: "Blantyre",
    serviceType: "STANDARD", weightBand: "0-1kg", weightKg: 0.8,
    senderName: "Sender A", senderPhone: "+265881111111",
    receiverName: "Receiver B", receiverPhone: "+265992222222",
    notificationConsent: true,
    ...overrides,
  });

  async function stop() {
    server.close();
    await mongoose.disconnect();
    await fs.rm(uploadDir, { recursive: true, force: true });
    await mongod.stop();
  }

  return { base, call, tokens, mps, skynet, users, models, parcelBody, stop, DEMO_API_KEY };
}
