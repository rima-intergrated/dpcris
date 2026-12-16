import "dotenv/config";
import { connectDB } from "../config/db.js";
import { env } from "../config/env.js";
import mongoose from "mongoose";
import fs from "fs/promises";
import path from "path";
import {
  Operator,
  User,
  Tariff,
  ServiceStandardRule,
  Parcel,
  Complaint,
  Counter,
  ApiClient,
  ComplaintEvidence,
  ComplaintMessage,
  GuardrailAction,
  AuditLog,
} from "../models/index.js";
import { nextSequence } from "../models/Counter.js";
import { sha256Hash, generateTrackingId, generateQrPayload, generateComplaintRef } from "../utils/helpers.js";
import bcrypt from "bcryptjs";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUS,
  LICENSE_STATUS,
  PARCEL_STATUS,
  SERVICE_TYPES,
  SLA_STATUS,
  USER_ROLES,
  USER_STATUS,
} from "../utils/constants.js";
import { appendParcelEvent } from "../services/parcelEvent.service.js";

async function clearAll() {
  // Immutable collections (ParcelEvent/AuditLog) block Mongoose deletes by
  // design, so reset goes through raw collections (seed-only path).
  // Clears every collection in the seed database.
  const cols = await mongoose.connection.db.listCollections().toArray();
  for (const col of cols) {
    await mongoose.connection.collection(col.name).deleteMany({});
  }
}

export const DEMO_API_KEY = "dpcris_demo_skynet_key_0123456789abcdef0123456789abcdef";

async function seed() {
  await connectDB(env.mongoUri);
  console.log("[seed] connected to", env.mongoUri);

  const shouldReset = process.argv.includes("--reset");
  if (shouldReset) {
    console.log("[seed] resetting collections...");
    await clearAll();
  }

  const existing = await Operator.countDocuments();
  if (existing > 0 && !shouldReset) {
    console.log("[seed] data already exists; skipping (use --reset to wipe)");
    process.exit(0);
  }

  const passwordHash = await bcrypt.hash("Password123!", 10);

  // --- Operators (realistic Malawi context) ---
  const operators = await Operator.insertMany([
    {
      code: "MPS",
      name: "Malawi Posts Corporation",
      tradingName: "Malawi Posts",
      licenseNumber: "MACRA-POST-001",
      licenseStatus: LICENSE_STATUS.VALID,
      licenseIssuedAt: new Date("2024-01-01"),
      licenseExpiresAt: new Date("2027-12-31"),
      contactEmail: "info@malawiposts.mw",
      contactPhone: "+265 1 773 000",
      address: "Glyn Jones Road, Blantyre",
      district: "Blantyre",
      lastLicenseSyncAt: new Date(),
      lastLicenseSyncSource: "MOCK_MACRA_LICENSING",
    },
    {
      code: "SKYNET",
      name: "Skynet Courier Malawi",
      tradingName: "Skynet",
      licenseNumber: "MACRA-COUR-014",
      licenseStatus: LICENSE_STATUS.VALID,
      licenseIssuedAt: new Date("2024-06-01"),
      licenseExpiresAt: new Date("2026-12-31"),
      contactEmail: "ops@skynet.mw",
      contactPhone: "+265 999 111 222",
      address: "Area 3, Lilongwe",
      district: "Lilongwe",
      lastLicenseSyncAt: new Date(),
      lastLicenseSyncSource: "MOCK_MACRA_LICENSING",
    },
    {
      code: "SPEED",
      name: "Speed Courier Services",
      tradingName: "Speed Courier",
      licenseNumber: "MACRA-COUR-022",
      licenseStatus: LICENSE_STATUS.SUSPENDED,
      licenseIssuedAt: new Date("2023-03-01"),
      licenseExpiresAt: new Date("2026-03-01"),
      contactEmail: "support@speedcourier.mw",
      contactPhone: "+265 888 333 444",
      address: "Mzuzu City Centre",
      district: "Mzuzu",
      lastLicenseSyncAt: new Date(),
      lastLicenseSyncSource: "MOCK_MACRA_LICENSING",
    },
  ]);

  const [mps, skynet, speed] = operators;

  // --- Users (RBAC) ---
  const users = await User.insertMany([
    {
      email: "admin@macra.mw",
      fullName: "MACRA System Admin",
      phone: "+265 1 771 000",
      passwordHash,
      role: USER_ROLES.MACRA_ADMIN,
      status: USER_STATUS.ACTIVE,
      mfaEnabled: true,
    },
    {
      email: "officer@macra.mw",
      fullName: "MACRA Compliance Officer",
      phone: "+265 1 771 001",
      passwordHash,
      role: USER_ROLES.MACRA_OFFICER,
      status: USER_STATUS.ACTIVE,
      mfaEnabled: true,
    },
    {
      email: "admin@mps.mw",
      fullName: "MPS Admin",
      phone: "+265 999 200 001",
      passwordHash,
      role: USER_ROLES.OPERATOR_ADMIN,
      status: USER_STATUS.ACTIVE,
      operatorId: mps._id,
    },
    {
      email: "agent@mps.mw",
      fullName: "MPS Field Agent Lilongwe",
      staffCode: "MPS-AG-001",
      phone: "+265 999 200 002",
      passwordHash,
      role: USER_ROLES.FIELD_AGENT,
      status: USER_STATUS.ACTIVE,
      operatorId: mps._id,
    },
    {
      email: "admin@skynet.mw",
      fullName: "Skynet Admin",
      phone: "+265 999 300 001",
      passwordHash,
      role: USER_ROLES.OPERATOR_ADMIN,
      status: USER_STATUS.ACTIVE,
      operatorId: skynet._id,
    },
    {
      email: "consumer@example.mw",
      fullName: "Test Consumer",
      phone: "+265 888 000 111",
      passwordHash,
      role: USER_ROLES.CONSUMER,
      status: USER_STATUS.ACTIVE,
      nationalIdHash: sha256Hash("MW-NID-EXAMPLE-001"),
    },
  ]);

  const mpsAgent = users.find((u) => u.email === "agent@mps.mw");
  const skynetAdmin = users.find((u) => u.email === "admin@skynet.mw");

  // --- Tariffs (effective-dated, MWK) ---
  await Tariff.insertMany([
    {
      operatorId: mps._id,
      name: "MPS Standard 0-1kg LLW-BT",
      serviceType: SERVICE_TYPES.STANDARD,
      originZone: "Lilongwe",
      destinationZone: "Blantyre",
      weightBand: "0-1kg",
      currency: "MWK",
      basePriceMwk: 5000,
      regulatoryFeeMwk: 250,
      regulatoryFeePct: 5,
      effectiveFrom: new Date("2025-01-01"),
      isActive: true,
    },
    {
      operatorId: mps._id,
      name: "MPS Express 0-1kg LLW-BT",
      serviceType: SERVICE_TYPES.EXPRESS,
      originZone: "Lilongwe",
      destinationZone: "Blantyre",
      weightBand: "0-1kg",
      currency: "MWK",
      basePriceMwk: 9000,
      regulatoryFeeMwk: 450,
      regulatoryFeePct: 5,
      effectiveFrom: new Date("2025-01-01"),
      isActive: true,
    },
    {
      operatorId: skynet._id,
      name: "Skynet Same Day 0-2kg LLW-LLW",
      serviceType: SERVICE_TYPES.SAME_DAY,
      originZone: "Lilongwe",
      destinationZone: "Lilongwe",
      weightBand: "0-2kg",
      currency: "MWK",
      basePriceMwk: 12000,
      regulatoryFeeMwk: 600,
      regulatoryFeePct: 5,
      effectiveFrom: new Date("2025-01-01"),
      isActive: true,
    },
    {
      operatorId: mps._id,
      name: "MPS Express 1-5kg LLW-Zomba",
      serviceType: SERVICE_TYPES.EXPRESS,
      originZone: "Lilongwe",
      destinationZone: "Zomba",
      weightBand: "1-5kg",
      currency: "MWK",
      basePriceMwk: 15000,
      regulatoryFeeMwk: 750,
      regulatoryFeePct: 5,
      effectiveFrom: new Date("2025-01-01"),
      isActive: true,
    },
    {
      operatorId: mps._id,
      name: "MPS Economy 5-10kg BT-Mzuzu",
      serviceType: SERVICE_TYPES.ECONOMY,
      originZone: "Blantyre",
      destinationZone: "Mzuzu",
      weightBand: "5-10kg",
      currency: "MWK",
      basePriceMwk: 22000,
      regulatoryFeeMwk: 1100,
      regulatoryFeePct: 5,
      effectiveFrom: new Date("2025-01-01"),
      isActive: true,
    },
    {
      operatorId: null,
      name: "MACRA Reference Standard National 0-1kg",
      serviceType: SERVICE_TYPES.STANDARD,
      originZone: "*",
      destinationZone: "*",
      weightBand: "0-1kg",
      currency: "MWK",
      basePriceMwk: 5500,
      regulatoryFeeMwk: 275,
      regulatoryFeePct: 5,
      effectiveFrom: new Date("2025-01-01"),
      isActive: true,
    },
    // National fallbacks so the tariff engine always resolves a price.
    ...[
      { serviceType: SERVICE_TYPES.EXPRESS, band: "0-1kg", price: 9500 },
      { serviceType: SERVICE_TYPES.EXPRESS, band: "1-5kg", price: 16000 },
      { serviceType: SERVICE_TYPES.SAME_DAY, band: "0-1kg", price: 8000 },
      { serviceType: SERVICE_TYPES.SAME_DAY, band: "0-2kg", price: 11000 },
      { serviceType: SERVICE_TYPES.SAME_DAY, band: "1-5kg", price: 18000 },
      { serviceType: SERVICE_TYPES.OVERNIGHT, band: "0-1kg", price: 17000 },
      { serviceType: SERVICE_TYPES.OVERNIGHT, band: "1-5kg", price: 24000 },
      { serviceType: SERVICE_TYPES.ECONOMY, band: "0-1kg", price: 4000 },
      { serviceType: SERVICE_TYPES.ECONOMY, band: "5-10kg", price: 20000 },
      { serviceType: SERVICE_TYPES.STANDARD, band: "1-5kg", price: 9000 },
      { serviceType: SERVICE_TYPES.STANDARD, band: "5-10kg", price: 16000 },
    ].map((fallbackTariff) => ({
      operatorId: null,
      name: `MACRA Reference ${fallbackTariff.serviceType} National ${fallbackTariff.band}`,
      serviceType: fallbackTariff.serviceType,
      originZone: "*",
      destinationZone: "*",
      weightBand: fallbackTariff.band,
      currency: "MWK",
      basePriceMwk: fallbackTariff.price,
      regulatoryFeeMwk: Math.round(fallbackTariff.price * 0.05),
      regulatoryFeePct: 5,
      effectiveFrom: new Date("2025-01-01"),
      isActive: true,
    })),
  ]);

  // --- Demo API client for Layer 3 ingest (Skynet TMS) ---
  await ApiClient.create({
    operatorId: skynet._id,
    name: "Skynet TMS (demo)",
    keyHash: sha256Hash(DEMO_API_KEY),
    keyPrefix: DEMO_API_KEY.slice(0, 12),
  });

  // --- Service standard rules (SLA engine, no-code config) ---
  await ServiceStandardRule.insertMany([
    {
      name: "National Standard (default)",
      operatorId: null,
      serviceType: SERVICE_TYPES.STANDARD,
      originZone: "*",
      destinationZone: "*",
      maxTransitHours: 72,
      atRiskThresholdPct: 80,
      isActive: true,
      ruleConfig: { escalateAfterHoursOverdue: 24, autoTraceOnMinorDelay: true },
    },
    {
      name: "National Express (default)",
      operatorId: null,
      serviceType: SERVICE_TYPES.EXPRESS,
      originZone: "*",
      destinationZone: "*",
      maxTransitHours: 24,
      atRiskThresholdPct: 75,
      isActive: true,
      ruleConfig: { escalateAfterHoursOverdue: 6, autoTraceOnMinorDelay: true },
    },
    {
      name: "Same Day Lilongwe Local",
      operatorId: null,
      serviceType: SERVICE_TYPES.SAME_DAY,
      originZone: "Lilongwe",
      destinationZone: "Lilongwe",
      maxTransitHours: 10,
      atRiskThresholdPct: 70,
      isActive: true,
      ruleConfig: { escalateAfterHoursOverdue: 2, autoTraceOnMinorDelay: true },
    },
    {
      name: "National Overnight (default)",
      operatorId: null,
      serviceType: SERVICE_TYPES.OVERNIGHT,
      originZone: "*",
      destinationZone: "*",
      maxTransitHours: 24,
      atRiskThresholdPct: 75,
      isActive: true,
      ruleConfig: { escalateAfterHoursOverdue: 6, autoTraceOnMinorDelay: true },
    },
    {
      name: "Mzuzu to Blantyre Economy",
      operatorId: null,
      serviceType: SERVICE_TYPES.ECONOMY,
      originZone: "Mzuzu",
      destinationZone: "Blantyre",
      maxTransitHours: 120,
      atRiskThresholdPct: 85,
      isActive: true,
      ruleConfig: { escalateAfterHoursOverdue: 24, autoTraceOnMinorDelay: false },
    },
  ]);

  // --- Parcels with immutable lifecycle events (Malawi routes) ---
  const parcelSeeds = [
    {
      operator: mps,
      createdBy: mpsAgent,
      origin: "Lilongwe Post Office",
      originDistrict: "Lilongwe",
      destination: "Blantyre Post Office",
      destinationDistrict: "Blantyre",
      serviceType: SERVICE_TYPES.STANDARD,
      weightBand: "0-1kg",
      weightKg: 0.8,
      appliedTariffMwk: 5000,
      regulatoryFeeMwk: 250,
      senderName: "Chikondi Banda",
      senderPhone: "+265881234567",
      senderAddress: "Area 47, Lilongwe",
      receiverName: "Tiyamike Phiri",
      receiverPhone: "+265991234567",
      receiverAddress: "Ndirande, Blantyre",
      notificationConsent: true,
      consentSource: "FIELD_APP",
      statusFlow: [PARCEL_STATUS.REGISTERED, PARCEL_STATUS.DISPATCHED, PARCEL_STATUS.IN_TRANSIT],
      slaStatus: SLA_STATUS.ON_TIME,
    },
    {
      operator: mps,
      createdBy: mpsAgent,
      origin: "Lilongwe Post Office",
      originDistrict: "Lilongwe",
      destination: "Zomba Post Office",
      destinationDistrict: "Zomba",
      serviceType: SERVICE_TYPES.EXPRESS,
      weightBand: "1-5kg",
      weightKg: 2.4,
      appliedTariffMwk: 15000,
      regulatoryFeeMwk: 750,
      senderName: "Mphatso Kamanga",
      senderPhone: "+265882223334",
      senderAddress: "Area 18, Lilongwe",
      receiverName: "Grace Mvula",
      receiverPhone: "+265995556667",
      receiverAddress: "Chancellor College, Zomba",
      notificationConsent: true,
      consentSource: "FIELD_APP",
      statusFlow: [PARCEL_STATUS.REGISTERED, PARCEL_STATUS.DISPATCHED, PARCEL_STATUS.IN_TRANSIT, PARCEL_STATUS.ARRIVED],
      slaStatus: SLA_STATUS.AT_RISK,
    },
    {
      operator: skynet,
      createdBy: skynetAdmin,
      origin: "Skynet Lilongwe Hub",
      originDistrict: "Lilongwe",
      destination: "Skynet Mzuzu Hub",
      destinationDistrict: "Mzuzu",
      serviceType: SERVICE_TYPES.OVERNIGHT,
      weightBand: "0-1kg",
      weightKg: 0.5,
      appliedTariffMwk: 18000,
      regulatoryFeeMwk: 900,
      senderName: "Limbani Nkhoma",
      senderPhone: "+265884445556",
      senderAddress: "City Centre, Lilongwe",
      receiverName: "Thokozani Mwale",
      receiverPhone: "+265997778889",
      receiverAddress: "Katoto, Mzuzu",
      notificationConsent: false,
      consentSource: "API",
      statusFlow: [PARCEL_STATUS.REGISTERED, PARCEL_STATUS.DISPATCHED],
      slaStatus: SLA_STATUS.ON_TIME,
    },
    {
      operator: mps,
      createdBy: mpsAgent,
      origin: "Blantyre Post Office",
      originDistrict: "Blantyre",
      destination: "Mzuzu Post Office",
      destinationDistrict: "Mzuzu",
      serviceType: SERVICE_TYPES.ECONOMY,
      weightBand: "5-10kg",
      weightKg: 7.2,
      appliedTariffMwk: 22000,
      regulatoryFeeMwk: 1100,
      senderName: "Dalitso Chirwa",
      senderPhone: "+265885551112",
      senderAddress: "Limbe, Blantyre",
      receiverName: "Wezzie Gondwe",
      receiverPhone: "+265993334445",
      receiverAddress: "Luwinga, Mzuzu",
      notificationConsent: true,
      consentSource: "FIELD_APP",
      statusFlow: [PARCEL_STATUS.REGISTERED, PARCEL_STATUS.DISPATCHED, PARCEL_STATUS.IN_TRANSIT, PARCEL_STATUS.ARRIVED, PARCEL_STATUS.COLLECTED],
      slaStatus: SLA_STATUS.DELAYED,
    },
  ];

  const createdParcels = [];
  for (const p of parcelSeeds) {
    const sequenceNumber = await nextSequence(`parcel:${p.operator.code}`);
    const trackingId = generateTrackingId({ operatorCode: p.operator.code, sequenceNumber });
    const qrPayload = generateQrPayload(trackingId);
    const now = Date.now();
    const expectedDeliveryAt = new Date(now + 72 * 60 * 60 * 1000);

    const parcel = await Parcel.create({
      trackingId,
      qrPayload,
      operatorId: p.operator._id,
      operatorLicenseStatusSnapshot: p.operator.licenseStatus,
      operatorLicenseNumberSnapshot: p.operator.licenseNumber,
      origin: p.origin,
      originDistrict: p.originDistrict,
      destination: p.destination,
      destinationDistrict: p.destinationDistrict,
      serviceType: p.serviceType,
      weightBand: p.weightBand,
      weightKg: p.weightKg,
      appliedTariffMwk: p.appliedTariffMwk,
      regulatoryFeeMwk: p.regulatoryFeeMwk,
      revenueBalanceMwk: p.appliedTariffMwk - p.regulatoryFeeMwk,
      currency: "MWK",
      senderName: p.senderName,
      senderPhone: p.senderPhone,
      senderAddress: p.senderAddress,
      receiverName: p.receiverName,
      receiverPhone: p.receiverPhone,
      receiverAddress: p.receiverAddress,
      notificationConsent: p.notificationConsent,
      consentCapturedAt: p.notificationConsent ? new Date() : null,
      consentSource: p.consentSource,
      consentEvidence: p.notificationConsent ? "checkbox-confirmed" : null,
      currentStatus: p.statusFlow[p.statusFlow.length - 1],
      slaStatus: p.slaStatus,
      expectedDeliveryAt,
      actualDeliveredAt: p.statusFlow.includes(PARCEL_STATUS.COLLECTED) ? new Date() : null,
      source: "FIELD_APP",
      createdById: p.createdBy?._id || null,
    });

    // Immutable event log
    let offsetMinutes = 0;
    for (const status of p.statusFlow) {
      offsetMinutes += 90;
      await appendParcelEvent({
        parcelId: parcel._id,
        operatorId: parcel.operatorId,
        eventType: status,
        eventTime: new Date(now - (p.statusFlow.length * 90 - offsetMinutes) * 60 * 1000),
        location: status === PARCEL_STATUS.REGISTERED ? p.origin : p.destination,
        notes: `Seeded ${status} event`,
        source: "FIELD_APP",
        actorUserId: p.createdBy?._id || null,
        actorType: "USER",
      });
    }

    createdParcels.push(parcel);
  }

  // --- Complaints (with messages + evidence files for the Layer 5 viewer) ---
  const officerUser = users.find((u) => u.email === "officer@macra.mw");
  const complaintSeq = await nextSequence("complaint");
  const complaint1 = await Complaint.create({
    referenceNo: generateComplaintRef(complaintSeq),
    parcelId: createdParcels[1]._id,
    operatorId: mps._id,
    complainantName: "Grace Mvula",
    complainantPhone: "+265995556667",
    complainantEmail: "grace.mvula@example.mw",
    category: COMPLAINT_CATEGORIES.DELAY,
    description: "Parcel has not arrived in Zomba within the expected express timeframe.",
    status: COMPLAINT_STATUS.OPEN,
  });
  const complaint2 = await Complaint.create({
    referenceNo: generateComplaintRef(await nextSequence("complaint")),
    parcelId: createdParcels[2]._id,
    operatorId: skynet._id,
    complainantName: "Limbani Nkhoma",
    complainantPhone: "+265884445556",
    category: COMPLAINT_CATEGORIES.LOSS,
    description: "Overnight parcel dispatched from Lilongwe has not been scanned in Mzuzu.",
    status: COMPLAINT_STATUS.UNDER_REVIEW,
  });
  const complaint3 = await Complaint.create({
    referenceNo: generateComplaintRef(await nextSequence("complaint")),
    parcelId: createdParcels[0]._id,
    operatorId: mps._id,
    complainantName: "Chikondi Banda",
    complainantPhone: "+265881234567",
    complainantEmail: "chikondi.banda@example.mw",
    category: COMPLAINT_CATEGORIES.DAMAGE,
    description: "Outer packaging torn on arrival in Blantyre; contents require inspection.",
    status: COMPLAINT_STATUS.ESCALATED,
  });
  await Complaint.create({
    referenceNo: generateComplaintRef(await nextSequence("complaint")),
    parcelId: createdParcels[3]._id,
    operatorId: mps._id,
    complainantName: "Wezzie Gondwe",
    complainantPhone: "+265993334445",
    category: COMPLAINT_CATEGORIES.OVERCHARGE,
    description: "Charged above the published Blantyre-Mzuzu economy tariff.",
    status: COMPLAINT_STATUS.RESOLVED,
    resolutionNotes: "Refund of MWK 2,000 issued after tariff audit confirmed overcharge.",
    resolvedAt: new Date(),
    rating: 4,
    ratingComment: "Resolved fairly, though delivery was late.",
  });

  await ComplaintMessage.insertMany([
    {
      complaintId: complaint1._id,
      authorRole: "CONSUMER",
      message: "The parcel was due yesterday. Please advise where it is now.",
    },
    {
      complaintId: complaint1._id,
      authorUserId: officerUser._id,
      authorRole: "MACRA_OFFICER",
      message: "MPS has been asked to provide a trace update within one business day.",
      isInternal: true,
    },
    {
      complaintId: complaint2._id,
      authorUserId: officerUser._id,
      authorRole: "MACRA_OFFICER",
      message: "Skynet to confirm last GPS scan and hub handover record.",
      isInternal: true,
    },
  ]);

  // Evidence files on disk (uploads/complaints/<id>/) so the viewer/download works after seeding.
  for (const [complaint, label] of [
    [complaint1, "Seed evidence: depot receipt photo transcribed - parcel handed in at Lilongwe Post Office."],
    [complaint3, "Seed evidence: damaged outer packaging noted at Blantyre intake."],
  ]) {
    const dir = path.resolve(env.uploadDir, "complaints", String(complaint._id));
    await fs.mkdir(dir, { recursive: true });
    const fileName = `seed-evidence-${complaint.referenceNo}.txt`;
    const content = `${label}\nComplaint: ${complaint.referenceNo}\nExported: ${new Date().toISOString()}\n`;
    await fs.writeFile(path.join(dir, fileName), content, "utf8");
    await ComplaintEvidence.create({
      complaintId: complaint._id,
      fileName,
      mimeType: "text/plain",
      sizeBytes: Buffer.byteLength(content),
      storagePath: path.posix.join("complaints", String(complaint._id), fileName),
      sha256: sha256Hash(content),
      uploadedById: officerUser._id,
    });
  }

  // --- Guardrail actions (explainable automation demos for Layer 5) ---
  await GuardrailAction.insertMany([
    {
      parcelId: createdParcels[3]._id,
      operatorId: mps._id,
      ruleKey: "SLA_SEVERE_BREACH_ESCALATE",
      severity: "HIGH",
      status: "TRIGGERED",
      triggerReason: `Parcel ${createdParcels[3].trackingId} is 31.5h overdue (escalation threshold 24h) on Blantyre to Mzuzu (ECONOMY).`,
      triggerSnapshot: { hoursOverdue: 31.5, maxTransitHours: 120, expectedDeliveryAt: createdParcels[3].expectedDeliveryAt },
      actionTaken: "ESCALATED_TO_MACRA_OFFICER",
      aiMode: "RULE_ENGINE",
    },
    {
      parcelId: createdParcels[1]._id,
      operatorId: mps._id,
      ruleKey: "SLA_AT_RISK_MONITOR",
      severity: "LOW",
      status: "TRIGGERED",
      triggerReason: `Parcel ${createdParcels[1].trackingId} has consumed 82% of its transit budget and is AT_RISK.`,
      triggerSnapshot: { elapsedPct: 82, maxTransitHours: 24, expectedDeliveryAt: createdParcels[1].expectedDeliveryAt },
      actionTaken: "AUTOMATED_MONITORING",
      aiMode: "RULE_ENGINE",
    },
    {
      parcelId: createdParcels[0]._id,
      operatorId: mps._id,
      ruleKey: "SLA_MINOR_DELAY_TRACE",
      severity: "MEDIUM",
      status: "OVERRIDDEN",
      triggerReason: `Parcel ${createdParcels[0].trackingId} was 3.2h overdue; automated trace opened.`,
      triggerSnapshot: { hoursOverdue: 3.2, maxTransitHours: 72 },
      actionTaken: "AUTO_TRACE_CREATED",
      aiMode: "RULE_ENGINE",
      humanOverride: true,
      overrideReason: "Carrier confirmed vehicle breakdown was cleared; parcel arrived same day. Trace closed by officer review.",
      overriddenById: officerUser._id,
      overriddenAt: new Date(),
    },
    {
      parcelId: createdParcels[2]._id,
      operatorId: skynet._id,
      ruleKey: "SLA_MINOR_DELAY_TRACE",
      severity: "MEDIUM",
      status: "TRIGGERED",
      triggerReason: `Parcel ${createdParcels[2].trackingId} is 7.5h overdue on Lilongwe to Mzuzu (OVERNIGHT); automated trace opened and operator notified.`,
      triggerSnapshot: { hoursOverdue: 7.5, maxTransitHours: 24 },
      actionTaken: "AUTO_TRACE_CREATED",
      aiMode: "RULE_ENGINE",
    },
  ]);

  await AuditLog.insertMany([
    {
      actorType: "USER",
      actorUserId: officerUser._id,
      action: "LOGIN",
      entityType: "User",
      entityId: String(officerUser._id),
      summary: `User ${officerUser.email} (MACRA_OFFICER) logged in via MFA`,
    },
    {
      actorType: "AI_GUARDRAIL",
      actorLabel: "guardrail-engine",
      operatorId: mps._id,
      action: "AI_GUARDRAIL_TRIGGERED",
      entityType: "Parcel",
      entityId: createdParcels[3].trackingId,
      severity: "WARN",
      summary: `SLA_SEVERE_BREACH_ESCALATE: Parcel ${createdParcels[3].trackingId} is 31.5h overdue on Blantyre to Mzuzu (ECONOMY).`,
    },
    {
      actorType: "USER",
      actorUserId: officerUser._id,
      operatorId: mps._id,
      action: "AI_GUARDRAIL_OVERRIDDEN",
      entityType: "GuardrailAction",
      severity: "WARN",
      summary: `Human override of SLA_MINOR_DELAY_TRACE by ${officerUser.email}: carrier breakdown cleared.`,
    },
  ]);

  console.log("[seed] done.");
  console.log(`  operators: ${operators.length}`);
  console.log(`  users: ${users.length}`);
  console.log(`  parcels: ${createdParcels.length}`);
  console.log("  demo login: admin@macra.mw / Password123!");
  console.log(`  demo ingest API key (Skynet): ${DEMO_API_KEY}`);
  process.exit(0);
}

seed().catch((err) => {
  console.error("[seed] failed:", err);
  process.exit(1);
});




