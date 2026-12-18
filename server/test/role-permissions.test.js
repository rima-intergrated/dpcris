import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_PERMISSIONS,
  defaultPermissionsFor,
  normalizePermissionSet,
} from "../src/services/rolePermissions.service.js";
import { PERMISSION_VALUES } from "../src/utils/constants.js";

describe("normalizePermissionSet", () => {
  it("dedupes and returns canonical PERMISSION_VALUES order", () => {
    const out = normalizePermissionSet("FIELD_AGENT", ["parcels:write", "parcels:read", "parcels:write"]);
    assert.deepEqual(out, ["parcels:read", "parcels:write"]);
  });

  it("rejects unknown permissions", () => {
    assert.throws(
      () => normalizePermissionSet("FIELD_AGENT", ["bogus:read"]),
      (err) => err.code === "UNKNOWN_PERMISSION" && /bogus:read/.test(err.message)
    );
  });

  it("rejects non-array input", () => {
    assert.throws(
      () => normalizePermissionSet("FIELD_AGENT", "parcels:read"),
      (err) => err.code === "INVALID_PERMISSIONS"
    );
  });

  it("keeps MACRA_ADMIN immutable", () => {
    assert.throws(
      () => normalizePermissionSet("MACRA_ADMIN", []),
      (err) => err.code === "ROLE_IMMUTABLE"
    );
  });

  it("rejects unknown roles", () => {
    assert.throws(
      () => normalizePermissionSet("SUPERUSER", []),
      (err) => err.code === "ROLE_NOT_FOUND"
    );
  });
});

describe("default bundles", () => {
  it("MACRA_ADMIN defaults to every permission", () => {
    assert.equal(defaultPermissionsFor("MACRA_ADMIN").length, ALL_PERMISSIONS.length);
    assert.equal(ALL_PERMISSIONS.length, PERMISSION_VALUES.length);
    assert.ok(defaultPermissionsFor("MACRA_ADMIN").includes("roles:manage"));
  });

  it("MACRA_OFFICER can read the matrix but not manage it by default", () => {
    const perms = defaultPermissionsFor("MACRA_OFFICER");
    assert.ok(perms.includes("roles:read"));
    assert.ok(!perms.includes("roles:manage"));
  });
});
