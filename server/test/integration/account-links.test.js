import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.js";

/**
 * Invite & password-reset links:
 * - admin-created users start PENDING and set their own password via a
 *   single-use, purpose-bound link (hashed at rest, expiring);
 * - resending supersedes the previous link; used/expired links fail;
 * - completing a reset revokes all pre-reset sessions (tokenVersion);
 * - public forgot-password never reveals whether an account exists.
 */
let h;
let agent;
let agentPassword = "AgentPass123!";

const tokenFromLink = (link) => new URL(link).searchParams.get("token");

async function createPendingAgent(email) {
  const res = await h.call("POST", "/users", {
    token: h.tokens.mpsAdmin,
    body: { fullName: "Link Test Agent", email, phone: "+265999300001", role: "FIELD_AGENT" },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.user.status, "PENDING");
  return { id: res.json.user._id, inviteToken: tokenFromLink(res.json.inviteLink), inviteLink: res.json.inviteLink };
}

before(async () => {
  h = await startHarness("accountlinks");
});

after(async () => {
  await h.stop();
});

describe("invite links", () => {
  it("keeps invited users PENDING: login and cross-purpose use fail, acceptance activates", async () => {
    agent = await createPendingAgent("linkagent@mps.mw");

    const login = await h.call("POST", "/auth/login", {
      body: { email: "linkagent@mps.mw", password: "Password123!", audience: "field" },
    });
    assert.equal(login.status, 401);

    const wrongToken = await h.call("POST", "/auth/accept-invite", {
      body: { token: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", password: agentPassword },
    });
    assert.equal(wrongToken.status, 400);
    assert.equal(wrongToken.json.error.code, "ACCOUNT_LINK_INVALID");

    const crossPurpose = await h.call("POST", "/auth/reset-password", {
      body: { token: agent.inviteToken, password: agentPassword },
    });
    assert.equal(crossPurpose.status, 400);

    const accepted = await h.call("POST", "/auth/accept-invite", {
      body: { token: agent.inviteToken, password: agentPassword },
    });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.json.user.status, "ACTIVE");
    assert.equal(accepted.json.audience, "field");
    assert.ok(accepted.json.accessToken);
  });

  it("makes invite links single-use", async () => {
    const reuse = await h.call("POST", "/auth/accept-invite", {
      body: { token: agent.inviteToken, password: "AnotherPass123!" },
    });
    assert.equal(reuse.status, 400);
    assert.equal(reuse.json.error.code, "ACCOUNT_LINK_INVALID");
  });

  it("resending an invite supersedes the previous link", async () => {
    const pending = await createPendingAgent("linkagent2@mps.mw");
    const resent = await h.call("POST", `/users/${pending.id}/resend-invite`, {
      token: h.tokens.mpsAdmin,
      body: {},
    });
    assert.equal(resent.status, 200);
    const freshToken = tokenFromLink(resent.json.inviteLink);
    assert.notEqual(freshToken, pending.inviteToken);

    const stale = await h.call("POST", "/auth/accept-invite", {
      body: { token: pending.inviteToken, password: "AgentPass123!" },
    });
    assert.equal(stale.status, 400);

    const fresh = await h.call("POST", "/auth/accept-invite", {
      body: { token: freshToken, password: "AgentPass123!" },
    });
    assert.equal(fresh.status, 200);

    const resendActive = await h.call("POST", `/users/${pending.id}/resend-invite`, {
      token: h.tokens.mpsAdmin,
      body: {},
    });
    assert.equal(resendActive.status, 400);
  });

  it("rejects expired invite links", async () => {
    const pending = await createPendingAgent("linkagent3@mps.mw");
    await h.models.User.findByIdAndUpdate(pending.id, { inviteExpiresAt: new Date(Date.now() - 1000) });
    const expired = await h.call("POST", "/auth/accept-invite", {
      body: { token: pending.inviteToken, password: "AgentPass123!" },
    });
    assert.equal(expired.status, 400);
    assert.equal(expired.json.error.code, "ACCOUNT_LINK_INVALID");
  });
});

describe("password reset links", () => {
  it("resets the password and revokes all pre-reset sessions", async () => {
    const before = await h.call("POST", "/auth/login", {
      body: { email: "linkagent@mps.mw", password: agentPassword, audience: "field" },
    });
    assert.equal(before.status, 200);
    const oldToken = before.json.accessToken;

    const parcelsBefore = await h.call("GET", "/parcels", { token: oldToken });
    assert.equal(parcelsBefore.status, 200);

    const generated = await h.call("POST", `/users/${agent.id}/reset-password-link`, {
      token: h.tokens.mpsAdmin,
      body: {},
    });
    assert.equal(generated.status, 200);
    assert.match(generated.json.resetLink, /\/set-password\?type=reset&token=/);
    const resetToken = tokenFromLink(generated.json.resetLink);

    const reset = await h.call("POST", "/auth/reset-password", {
      body: { token: resetToken, password: "NewAgentPass456!" },
    });
    assert.equal(reset.status, 200);
    assert.equal(reset.json.user.status, "ACTIVE");

    // Old access token (pre-reset token version) and old password are both dead.
    const parcelsAfter = await h.call("GET", "/parcels", { token: oldToken });
    assert.equal(parcelsAfter.status, 401);
    const oldLogin = await h.call("POST", "/auth/login", {
      body: { email: "linkagent@mps.mw", password: agentPassword, audience: "field" },
    });
    assert.equal(oldLogin.status, 401);
    const newLogin = await h.call("POST", "/auth/login", {
      body: { email: "linkagent@mps.mw", password: "NewAgentPass456!", audience: "field" },
    });
    assert.equal(newLogin.status, 200);
    agentPassword = "NewAgentPass456!";

    const reuse = await h.call("POST", "/auth/reset-password", {
      body: { token: resetToken, password: "AnotherPass789!" },
    });
    assert.equal(reuse.status, 400);
  });

  it("enforces tenant/role rules on admin-generated reset links", async () => {
    const skynetPending = await h.call("POST", "/users", {
      token: h.tokens.macraAdmin,
      body: { fullName: "Skynet Pending", email: "pending@skynet.mw", role: "FIELD_AGENT", operatorId: String(h.skynet._id) },
    });
    assert.equal(skynetPending.status, 201);

    const crossTenant = await h.call("POST", `/users/${skynetPending.json.user._id}/reset-password-link`, {
      token: h.tokens.mpsAdmin,
      body: {},
    });
    assert.equal(crossTenant.status, 403);

    const macraAdminUser = h.users.find((user) => user.email === "admin@macra.mw");
    const officerAttempt = await h.call("POST", `/users/${macraAdminUser._id}/reset-password-link`, {
      token: h.tokens.macra,
      body: {},
    });
    assert.equal(officerAttempt.status, 403);
  });

  it("forgot-password answers generically and only links real accounts", async () => {
    const unknown = await h.call("POST", "/auth/forgot-password", {
      body: { email: "nobody@example.mw" },
    });
    assert.equal(unknown.status, 200);
    assert.ok(unknown.json.message.includes("If an account exists"));
    assert.equal(unknown.json.devLink, undefined);

    const known = await h.call("POST", "/auth/forgot-password", {
      body: { email: "consumer@example.mw" },
    });
    assert.equal(known.status, 200);
    assert.equal(known.json.message, unknown.json.message);
    // Dev harness (NODE_ENV=development) surfaces devLink like MFA devCode.
    assert.match(known.json.devLink, /type=reset&token=/);

    const resetToken = tokenFromLink(known.json.devLink);
    const reset = await h.call("POST", "/auth/reset-password", {
      body: { token: resetToken, password: "ConsumerNew123!" },
    });
    assert.equal(reset.status, 200);
    assert.equal(reset.json.audience, "consumer");

    const login = await h.call("POST", "/auth/login", {
      body: { email: "consumer@example.mw", password: "ConsumerNew123!", audience: "consumer" },
    });
    assert.equal(login.status, 200);
  });
});
