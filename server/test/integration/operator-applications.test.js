import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.js";

/**
 * Two routes to an operator tenant, one approval gate:
 * - Public application intake creates NO tenant/login; officers review it.
 * - Only APPROVED applications convert (MACRA_ADMIN), provisioning the
 *   Operator plus a PENDING first admin invited by link.
 * - Direct MACRA_ADMIN registration remains available for already-licensed
 *   operators, with VALID requiring an expiry date.
 */
let h;
let applicationA;
let applicationB;

const applicationBody = (overrides = {}) => ({
  name: "Zambezi Logistics Ltd",
  tradingName: "Zambezi Couriers",
  proposedCode: "ZBL",
  licenseNumber: "MACRA-COUR-099",
  contactName: "Mphatso Banda",
  contactEmail: "ops@zambezi.mw",
  contactPhone: "+265999100200",
  district: "Lilongwe",
  declarationAccepted: true,
  ...overrides,
});

before(async () => {
  h = await startHarness("opapps");
});

after(async () => {
  await h.stop();
});

describe("public operator applications", () => {
  it("accepts an application without creating a tenant or login", async () => {
    const operatorsBefore = await h.call("GET", "/operators", { token: h.tokens.macraAdmin });
    const totalBefore = operatorsBefore.json.pagination.total;

    const res = await h.call("POST", "/operator-applications", { body: applicationBody() });
    assert.equal(res.status, 201);
    assert.match(res.json.application.reference, /^APP-\d{4}-\d{6}$/);
    assert.equal(res.json.application.status, "SUBMITTED");
    applicationA = res.json.application;

    const operatorsAfter = await h.call("GET", "/operators", { token: h.tokens.macraAdmin });
    assert.equal(operatorsAfter.json.pagination.total, totalBefore);

    const login = await h.call("POST", "/auth/login", {
      body: { email: "ops@zambezi.mw", password: "Password123!", audience: "web" },
    });
    assert.equal(login.status, 401);
  });

  it("rejects duplicates of a pending licence number and undeclared submissions", async () => {
    const duplicate = await h.call("POST", "/operator-applications", {
      body: applicationBody({ contactEmail: "other@zambezi.mw" }),
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.error.code, "LICENSE_NUMBER_ALREADY_EXISTS");

    const undeclared = await h.call("POST", "/operator-applications", {
      body: applicationBody({ licenseNumber: "MACRA-COUR-100", contactEmail: "b@zambezi.mw", declarationAccepted: false }),
    });
    assert.equal(undeclared.status, 400);
  });

  it("tracks status only with the matching reference + email", async () => {
    const wrongEmail = await h.call("GET", `/operator-applications/track?reference=${applicationA.reference}&email=wrong@example.mw`);
    assert.equal(wrongEmail.status, 404);

    const tracked = await h.call("GET", `/operator-applications/track?reference=${applicationA.reference}&email=OPS@zambezi.mw`);
    assert.equal(tracked.status, 200);
    assert.equal(tracked.json.application.status, "SUBMITTED");
    assert.equal(tracked.json.application.converted, false);
  });

  it("is officer/admin-only for review", async () => {
    const list = await h.call("GET", "/operator-applications", { token: h.tokens.macra });
    assert.equal(list.status, 200);
    assert.ok(list.json.data.length >= 1);

    const asOperator = await h.call("GET", "/operator-applications", { token: h.tokens.mpsAdmin });
    assert.equal(asOperator.status, 403);
  });
});

describe("review and rejection", () => {
  it("moves SUBMITTED -> UNDER_REVIEW and requires a reason to reject", async () => {
    const created = await h.call("POST", "/operator-applications", {
      body: applicationBody({ name: "Shire Freight Ltd", proposedCode: "SHF", licenseNumber: "MACRA-COUR-101", contactEmail: "ops@shire.mw" }),
    });
    assert.equal(created.status, 201);
    applicationB = created.json.application;
    const id = applicationB.id || (await h.call("GET", "/operator-applications", { token: h.tokens.macra })).json.data.find((row) => row.reference === applicationB.reference)._id;

    const review = await h.call("PATCH", `/operator-applications/${id}/status`, {
      token: h.tokens.macra,
      body: { status: "UNDER_REVIEW" },
    });
    assert.equal(review.status, 200);
    assert.equal(review.json.application.status, "UNDER_REVIEW");
    applicationB.id = id;

    const rejectNoReason = await h.call("PATCH", `/operator-applications/${id}/status`, {
      token: h.tokens.macra,
      body: { status: "REJECTED" },
    });
    assert.equal(rejectNoReason.status, 400);

    const rejected = await h.call("PATCH", `/operator-applications/${id}/status`, {
      token: h.tokens.macra,
      body: { status: "REJECTED", decisionReason: "Licence documents incomplete" },
    });
    assert.equal(rejected.status, 200);

    const approveRejected = await h.call("PATCH", `/operator-applications/${id}/status`, {
      token: h.tokens.macraAdmin,
      body: { status: "APPROVED" },
    });
    assert.equal(approveRejected.status, 409);
  });
});

describe("conversion of an approved application", () => {
  it("approves, then only MACRA_ADMIN converts into operator + invited first admin", async () => {
    const id = (await h.call("GET", "/operator-applications", { token: h.tokens.macra })).json.data.find(
      (row) => row.reference === applicationA.reference
    )._id;
    applicationA.id = id;

    const approved = await h.call("PATCH", `/operator-applications/${id}/status`, {
      token: h.tokens.macra,
      body: { status: "APPROVED", decisionReason: "Licence MACRA-COUR-099 verified" },
    });
    assert.equal(approved.status, 200);

    const convertBody = {
      code: "ZBL",
      licenseNumber: "MACRA-COUR-099",
      licenseStatus: "VALID",
      licenseExpiresAt: "2027-12-31",
      adminFullName: "Mphatso Banda",
      adminEmail: "admin@zambezi.mw",
      adminPhone: "+265999100200",
    };

    const officerConvert = await h.call("POST", `/operator-applications/${id}/convert`, {
      token: h.tokens.macra,
      body: convertBody,
    });
    assert.equal(officerConvert.status, 403);

    const converted = await h.call("POST", `/operator-applications/${id}/convert`, {
      token: h.tokens.macraAdmin,
      body: convertBody,
    });
    assert.equal(converted.status, 201);
    assert.equal(converted.json.operator.code, "ZBL");
    assert.equal(converted.json.operatorAdmin.status, "PENDING");
    assert.equal(converted.json.operatorAdmin.role, "OPERATOR_ADMIN");
    assert.equal(String(converted.json.operatorAdmin.operatorId), String(converted.json.operator._id));
    assert.match(converted.json.inviteLink, /type=invite&token=/);
    assert.equal(converted.json.application.status, "CONVERTED");
    assert.equal(String(converted.json.application.convertedOperatorId), String(converted.json.operator._id));

    const again = await h.call("POST", `/operator-applications/${id}/convert`, {
      token: h.tokens.macraAdmin,
      body: convertBody,
    });
    assert.equal(again.status, 409);

    // The invited first admin can activate and sign in (web audience).
    const inviteToken = new URL(converted.json.inviteLink).searchParams.get("token");
    const accepted = await h.call("POST", "/auth/accept-invite", {
      body: { token: inviteToken, password: "ZambeziPass123!" },
    });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.json.user.role, "OPERATOR_ADMIN");

    const login = await h.call("POST", "/auth/login", {
      body: { email: "admin@zambezi.mw", password: "ZambeziPass123!", audience: "web" },
    });
    assert.equal(login.status, 200);
  });

  it("direct registration still works for MACRA_ADMIN, and VALID requires an expiry", async () => {
    const noExpiry = await h.call("POST", "/operators", {
      token: h.tokens.macraAdmin,
      body: { code: "DRL", name: "Direct Logistics", licenseNumber: "MACRA-COUR-200", licenseStatus: "VALID" },
    });
    assert.equal(noExpiry.status, 400);

    const created = await h.call("POST", "/operators", {
      token: h.tokens.macraAdmin,
      body: {
        code: "DRL",
        name: "Direct Logistics",
        licenseNumber: "MACRA-COUR-200",
        licenseStatus: "VALID",
        licenseExpiresAt: "2027-06-30",
        contactEmail: "ops@direct.mw",
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.operator.code, "DRL");

    const officerCreate = await h.call("POST", "/operators", {
      token: h.tokens.macra,
      body: { code: "XXX", name: "Officer Attempt", licenseNumber: "MACRA-COUR-201" },
    });
    assert.equal(officerCreate.status, 403);
  });
});
