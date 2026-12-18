import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildSetPasswordLink,
  clearAccountTokens,
  generateAccountToken,
  issueInviteLink,
  issuePasswordResetLink,
  resolveLinkBase,
} from "../src/services/accountToken.service.js";
import { resolveWebBaseUrl } from "../src/config/env.js";
import { sha256Hash } from "../src/utils/helpers.js";

function fakeUser() {
  return {
    saved: 0,
    async save() {
      this.saved += 1;
    },
  };
}

describe("account token generation", () => {
  it("generates 32-byte base64url tokens and only stores their hash", () => {
    const { token, tokenHash } = generateAccountToken();
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(tokenHash, sha256Hash(token));
    assert.notEqual(tokenHash, token);
  });

  it("builds set-password links with purpose and token", () => {
    const link = buildSetPasswordLink({ type: "invite", token: "abcDEF123_-" });
    const url = new URL(link);
    assert.equal(url.pathname, "/set-password");
    assert.equal(url.searchParams.get("type"), "invite");
    assert.equal(url.searchParams.get("token"), "abcDEF123_-");
  });
});

describe("invite/reset issuance on a user document", () => {
  it("stores only hashes with future expiries, in separate purpose fields", async () => {
    const user = fakeUser();
    const invite = await issueInviteLink(user);
    assert.equal(user.inviteTokenHash, sha256Hash(invite.token));
    assert.ok(user.inviteExpiresAt.getTime() > Date.now() + 71 * 60 * 60 * 1000);
    assert.equal(user.passwordResetTokenHash, undefined);

    const reset = await issuePasswordResetLink(user);
    assert.equal(user.passwordResetTokenHash, sha256Hash(reset.token));
    assert.ok(user.passwordResetExpiresAt.getTime() > Date.now());
    assert.ok(user.passwordResetExpiresAt.getTime() < Date.now() + 61 * 60 * 1000);
    // Invite token untouched by reset issuance (purpose separation).
    assert.equal(user.inviteTokenHash, sha256Hash(invite.token));
    assert.equal(user.saved, 2);
  });

  it("re-issuing supersedes the previous token hash", async () => {
    const user = fakeUser();
    const first = await issueInviteLink(user);
    const second = await issueInviteLink(user);
    assert.notEqual(first.token, second.token);
    assert.equal(user.inviteTokenHash, sha256Hash(second.token));
    assert.notEqual(user.inviteTokenHash, sha256Hash(first.token));
  });

  it("clearAccountTokens removes both purposes", async () => {
    const user = fakeUser();
    await issueInviteLink(user);
    await issuePasswordResetLink(user);
    clearAccountTokens(user);
    assert.equal(user.inviteTokenHash, undefined);
    assert.equal(user.inviteExpiresAt, undefined);
    assert.equal(user.passwordResetTokenHash, undefined);
    assert.equal(user.passwordResetExpiresAt, undefined);
  });
});

describe("resolveWebBaseUrl (invite/reset link origin)", () => {
  it("prefers an explicit WEB_BASE_URL and normalises it", () => {
    assert.equal(resolveWebBaseUrl({ WEB_BASE_URL: "https://dpcris-recx.vercel.app/" }), "https://dpcris-recx.vercel.app");
    assert.equal(resolveWebBaseUrl({ WEB_BASE_URL: "dpcris-recx.vercel.app" }), "https://dpcris-recx.vercel.app");
  });

  it("uses Vercel's stable production domain over the deployment URL", () => {
    assert.equal(
      resolveWebBaseUrl({ VERCEL_PROJECT_PRODUCTION_URL: "dpcris-recx.vercel.app", VERCEL_URL: "dpcris-abc123.vercel.app" }),
      "https://dpcris-recx.vercel.app"
    );
  });

  it("falls back to the deployment URL for previews", () => {
    assert.equal(resolveWebBaseUrl({ VERCEL_URL: "dpcris-git-feat.vercel.app" }), "https://dpcris-git-feat.vercel.app");
  });

  it("never returns a localhost link in production or on Vercel", () => {
    assert.equal(resolveWebBaseUrl({ NODE_ENV: "production" }), "");
    assert.equal(resolveWebBaseUrl({ VERCEL: "1" }), "");
  });

  it("uses localhost only for local development", () => {
    assert.equal(resolveWebBaseUrl({}), "http://localhost:5173");
    assert.equal(resolveWebBaseUrl({ NODE_ENV: "development" }), "http://localhost:5173");
  });
});

describe("resolveLinkBase with a request", () => {
  const fakeReq = (host) => ({ get: () => host, headers: { host }, protocol: "https" });

  it("uses a *.vercel.app request host over the localhost dev fallback", () => {
    const link = buildSetPasswordLink({ type: "reset", token: "abc" }, fakeReq("dpcris-recx.vercel.app"));
    assert.ok(link.startsWith("https://dpcris-recx.vercel.app/set-password?"), link);
    assert.equal(resolveLinkBase(fakeReq("dpcris-recx.vercel.app")), "https://dpcris-recx.vercel.app");
  });

  it("does not trust arbitrary Host headers (host-header injection guard)", () => {
    const link = buildSetPasswordLink({ type: "reset", token: "abc" }, fakeReq("evil.example.com"));
    assert.ok(!link.includes("evil.example.com"), link);
  });
});
