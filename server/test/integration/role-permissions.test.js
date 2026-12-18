import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.js";

/**
 * Flexible role permissions:
 * - GET /roles exposes every role's effective bundle (+ defaults/counts);
 * - only MACRA_ADMIN (roles:manage) can change bundles;
 * - changes take effect immediately (revoked dashboard:read blocks the
 *   officer, reset restores it);
 * - MACRA_ADMIN is immutable and unknown permissions are rejected.
 */
let h;

before(async () => {
  h = await startHarness("roleperms");
});

after(async () => {
  await h.stop();
});

describe("roles matrix endpoint", () => {
  it("lists all roles with defaults; officer read-only, admin immutable", async () => {
    const res = await h.call("GET", "/roles", { token: h.tokens.macraAdmin });
    assert.equal(res.status, 200);
    assert.equal(res.json.roles.length, 5);
    assert.ok(res.json.permissions.includes("roles:manage"));

    const byRole = Object.fromEntries(res.json.roles.map((r) => [r.role, r]));
    assert.equal(byRole.MACRA_ADMIN.editable, false);
    assert.equal(byRole.MACRA_ADMIN.permissions.length, res.json.permissions.length);
    assert.equal(byRole.MACRA_OFFICER.editable, true);
    assert.ok(byRole.MACRA_OFFICER.permissions.includes("roles:read"));
    assert.ok(!byRole.MACRA_OFFICER.permissions.includes("roles:manage"));
    assert.ok(byRole.MACRA_OFFICER.userCount >= 1);
    assert.equal(byRole.MACRA_OFFICER.customized, false);

    const officerView = await h.call("GET", "/roles", { token: h.tokens.macra });
    assert.equal(officerView.status, 200);

    const denied = await h.call("PUT", "/roles/FIELD_AGENT/permissions", {
      token: h.tokens.macra,
      body: { permissions: [] },
    });
    assert.equal(denied.status, 403);
  });

  it("revoking a permission blocks the role immediately; reset restores it", async () => {
    const beforeRes = await h.call("GET", "/dashboard/summary?days=7", { token: h.tokens.macra });
    assert.equal(beforeRes.status, 200);

    const list = await h.call("GET", "/roles", { token: h.tokens.macraAdmin });
    const officer = list.json.roles.find((r) => r.role === "MACRA_OFFICER");
    const withoutDashboard = officer.permissions.filter((p) => p !== "dashboard:read");

    const put = await h.call("PUT", "/roles/MACRA_OFFICER/permissions", {
      token: h.tokens.macraAdmin,
      body: { permissions: withoutDashboard },
    });
    assert.equal(put.status, 200);
    assert.ok(!put.json.permissions.includes("dashboard:read"));

    const blocked = await h.call("GET", "/dashboard/summary?days=7", { token: h.tokens.macra });
    assert.equal(blocked.status, 403);

    const reset = await h.call("POST", "/roles/MACRA_OFFICER/reset", { token: h.tokens.macraAdmin });
    assert.equal(reset.status, 200);
    assert.ok(reset.json.permissions.includes("dashboard:read"));

    const restored = await h.call("GET", "/dashboard/summary?days=7", { token: h.tokens.macra });
    assert.equal(restored.status, 200);
  });

  it("rejects MACRA_ADMIN edits and unknown permissions", async () => {
    const adminEdit = await h.call("PUT", "/roles/MACRA_ADMIN/permissions", {
      token: h.tokens.macraAdmin,
      body: { permissions: [] },
    });
    assert.equal(adminEdit.status, 403);

    const bogus = await h.call("PUT", "/roles/FIELD_AGENT/permissions", {
      token: h.tokens.macraAdmin,
      body: { permissions: ["bogus:read"] },
    });
    assert.equal(bogus.status, 400);
  });
});
