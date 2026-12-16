import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.js";
import { generateTrackingId, parseSignedQrPayload } from "../../src/utils/helpers.js";

/**
 * Offline ID blocks + audience-scoped user management:
 * - a field agent can reserve a sequence block and issue final IDs from it offline;
 * - IDs outside a reserved block (or with a bad check char) are rejected;
 * - operator admins manage only their own field agents, officers never MACRA accounts;
 * - tokens are bound to one app surface (web/field/consumer).
 */
let h;
let block;
let blockTrackingId;
let newAgentId;

before(async () => {
  h = await startHarness("idblocks");
});

after(async () => {
  await h.stop();
});

describe("tracking ID blocks", () => {
  it("reserves a contiguous block for a device", async () => {
    const res = await h.call("POST", "/parcels/id-blocks", {
      token: h.tokens.mpsAgent,
      body: { deviceId: "device-test-1", size: 3 },
    });
    assert.equal(res.status, 201);
    block = res.json;
    assert.equal(block.operatorCode, "MPS");
    assert.equal(block.endSequence - block.startSequence, 2);
    blockTrackingId = generateTrackingId({ operatorCode: "MPS", sequenceNumber: block.startSequence, year: block.year });
  });

  it("accepts a parcel carrying an in-block tracking ID and signs its QR payload", async () => {
    const res = await h.call("POST", "/parcels/sync", {
      token: h.tokens.mpsAgent,
      body: {
        parcels: [
          { idempotencyKey: "blk-1", data: h.parcelBody({ trackingId: blockTrackingId, deviceId: "device-test-1" }) },
        ],
      },
    });
    assert.equal(res.json.summary.ok, 1);
    assert.equal(res.json.results[0].trackingId, blockTrackingId);

    const detail = await h.call("GET", `/parcels/${blockTrackingId}`, { token: h.tokens.mpsAgent });
    assert.equal(detail.status, 200);
    assert.equal(detail.json.parcel.captureDeviceId, "device-test-1");
    assert.equal(parseSignedQrPayload(detail.json.parcel.qrPayload), blockTrackingId);
  });

  it("rejects tracking IDs outside any reserved block", async () => {
    const outside = generateTrackingId({ operatorCode: "MPS", sequenceNumber: block.endSequence + 100, year: block.year });
    const res = await h.call("POST", "/parcels", {
      token: h.tokens.mpsAgent,
      body: h.parcelBody({ trackingId: outside }),
      headers: { "Idempotency-Key": "blk-outside-1" },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.error.code, "TRACKING_ID_NOT_ALLOCATED");
  });

  it("rejects tracking IDs with an invalid check character", async () => {
    const tampered = `${blockTrackingId.slice(0, -1)}${blockTrackingId.endsWith("0") ? "1" : "0"}`;
    const res = await h.call("POST", "/parcels", {
      token: h.tokens.mpsAgent,
      body: h.parcelBody({ trackingId: tampered }),
      headers: { "Idempotency-Key": "blk-tampered-1" },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.error.code, "INVALID_TRACKING_ID");
  });

  it("ignores client trackingId references on API ingest (server assigns)", async () => {
    const res = await h.call("POST", "/ingest/parcels", {
      apiKey: h.DEMO_API_KEY,
      body: h.parcelBody({ trackingId: "EXT-REFERENCE-123" }),
      headers: { "Idempotency-Key": "ingest-ext-ref-1" },
    });
    assert.equal(res.status, 201);
    assert.match(res.json.parcel.trackingId, /^MW-SKYNET-\d{4}-\d{6}-[0-9A-Z]$/);
  });

  it("does not let consumers reserve blocks", async () => {
    const res = await h.call("POST", "/parcels/id-blocks", {
      token: h.tokens.consumer,
      body: { deviceId: "consumer-device", size: 1 },
    });
    assert.equal(res.status, 403);
  });
});

describe("audience-scoped user management", () => {
  it("operator admins create only field agents, forced into their own tenant", async () => {
    const created = await h.call("POST", "/users", {
      token: h.tokens.mpsAdmin,
      body: { fullName: "New MPS Agent", email: "newagent@mps.mw", phone: "+265999200099", role: "FIELD_AGENT", staffCode: "mps-ag-099" },
    });
    assert.equal(created.status, 201);
    assert.equal(String(created.json.user.operatorId), String(h.mps._id));
    assert.equal(created.json.user.staffCode, "MPS-AG-099");
    // Invite-only creation: PENDING until the user sets their own password via the link.
    assert.equal(created.json.user.status, "PENDING");
    assert.match(created.json.inviteLink, /\/set-password\?type=invite&token=[A-Za-z0-9_-]+/);
    newAgentId = created.json.user._id;

    const blockedLogin = await h.call("POST", "/auth/login", {
      body: { email: "newagent@mps.mw", password: "Password123!", audience: "field" },
    });
    assert.equal(blockedLogin.status, 401);

    const inviteToken = new URL(created.json.inviteLink).searchParams.get("token");
    const accepted = await h.call("POST", "/auth/accept-invite", {
      body: { token: inviteToken, password: "Password123!" },
    });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.json.user.status, "ACTIVE");
    assert.equal(accepted.json.audience, "field");

    const asAdmin = await h.call("POST", "/users", {
      token: h.tokens.mpsAdmin,
      body: { fullName: "Sneaky Admin", email: "sneaky@mps.mw", role: "OPERATOR_ADMIN" },
    });
    assert.equal(asAdmin.status, 403);

    const asMacra = await h.call("POST", "/users", {
      token: h.tokens.mpsAdmin,
      body: { fullName: "Sneaky MACRA", email: "sneaky@macra.mw", role: "MACRA_ADMIN" },
    });
    assert.equal(asMacra.status, 403);
  });

  it("MACRA officers cannot create MACRA accounts; MACRA admins can create for any operator", async () => {
    const officerAttempt = await h.call("POST", "/users", {
      token: h.tokens.macra,
      body: { fullName: "Second Officer", email: "officer2@macra.mw", role: "MACRA_OFFICER" },
    });
    assert.equal(officerAttempt.status, 403);

    const byAdmin = await h.call("POST", "/users", {
      token: h.tokens.macraAdmin,
      body: { fullName: "Skynet Agent", email: "agent2@skynet.mw", role: "FIELD_AGENT", operatorId: String(h.skynet._id) },
    });
    assert.equal(byAdmin.status, 201);
    assert.equal(byAdmin.json.user.status, "PENDING");
    assert.ok(byAdmin.json.inviteLink);
    assert.equal(String(byAdmin.json.user.operatorId), String(h.skynet._id));
  });

  it("binds sessions to one app surface (field tokens cannot use web user admin)", async () => {
    const list = await h.call("GET", "/users", { token: h.tokens.mpsAgent });
    assert.equal(list.status, 403);
    assert.equal(list.json.error.code, "AUDIENCE_MISMATCH");

    const wrongSurface = await h.call("POST", "/auth/login", {
      body: { email: "agent@mps.mw", password: "Password123!", audience: "web" },
    });
    assert.equal(wrongSurface.status, 403);
    assert.equal(wrongSurface.json.error.code, "AUDIENCE_MISMATCH");
  });

  it("suspends and reactivates accounts (suspension blocks login immediately)", async () => {
    const suspended = await h.call("POST", `/users/${newAgentId}/suspend`, { token: h.tokens.macraAdmin, body: {} });
    assert.equal(suspended.status, 200);
    assert.equal(suspended.json.user.status, "SUSPENDED");

    const blockedLogin = await h.call("POST", "/auth/login", {
      body: { email: "newagent@mps.mw", password: "Password123!", audience: "field" },
    });
    assert.equal(blockedLogin.status, 403);

    const reactivated = await h.call("POST", `/users/${newAgentId}/reactivate`, { token: h.tokens.macraAdmin, body: {} });
    assert.equal(reactivated.status, 200);
    assert.equal(reactivated.json.user.status, "ACTIVE");

    const login = await h.call("POST", "/auth/login", {
      body: { email: "newagent@mps.mw", password: "Password123!", audience: "field" },
    });
    assert.equal(login.status, 200);
    assert.equal(login.json.audience, "field");
  });
});
