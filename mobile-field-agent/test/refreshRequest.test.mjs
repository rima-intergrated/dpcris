import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createApiRequest } from "../src/utils/refreshRequest.js";

/**
 * Refresh-on-401 recovery: agents work offline past the 1-hour access-token
 * expiry, so a SESSION_INVALID 401 must transparently refresh (single-flight)
 * and retry once — and must clear the session (never the queue) only when
 * the refresh token itself is dead.
 */

function fakeResponse(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  };
}

const sessionInvalid = () => fakeResponse(401, { error: { message: "Invalid or expired token", code: "SESSION_INVALID" } });

function harness({ fetchImpl, refreshImpl }) {
  const state = { token: "old-token", refreshCalls: 0, expiredCalls: 0, authHeaders: [] };
  const request = createApiRequest({
    baseUrl: "https://api.example.test/api/v1",
    getToken: async () => state.token,
    refreshSession: async () => {
      state.refreshCalls += 1;
      const tokens = await refreshImpl(state);
      if (tokens?.accessToken) state.token = tokens.accessToken;
      return tokens;
    },
    onSessionExpired: () => {
      state.expiredCalls += 1;
    },
    fetchImpl: async (url, opts) => {
      state.authHeaders.push(opts.headers.Authorization);
      return fetchImpl(url, opts, state);
    },
  });
  return { request, state };
}

describe("createApiRequest refresh recovery", () => {
  it("passes successful responses through without refreshing", async () => {
    const { request, state } = harness({
      fetchImpl: async () => fakeResponse(200, { ok: true }),
      refreshImpl: async () => null,
    });
    assert.deepEqual(await request("GET", "/parcels"), { ok: true });
    assert.equal(state.refreshCalls, 0);
    assert.equal(state.authHeaders[0], "Bearer old-token");
  });

  it("refreshes once on SESSION_INVALID and retries with the new token", async () => {
    let calls = 0;
    const { request, state } = harness({
      fetchImpl: async (_url, _opts, s) => {
        calls += 1;
        return s.token === "new-token" ? fakeResponse(200, { synced: 3 }) : sessionInvalid();
      },
      refreshImpl: async () => ({ accessToken: "new-token", refreshToken: "r2" }),
    });
    assert.deepEqual(await request("POST", "/parcels/sync", { parcels: [] }), { synced: 3 });
    assert.equal(state.refreshCalls, 1);
    assert.equal(calls, 2);
    assert.deepEqual(state.authHeaders, ["Bearer old-token", "Bearer new-token"]);
    assert.equal(state.expiredCalls, 0);
  });

  it("single-flights concurrent refreshes (one refresh for parallel 401s)", async () => {
    const { request, state } = harness({
      fetchImpl: async (_url, _opts, s) =>
        s.token === "new-token" ? fakeResponse(200, { ok: true }) : sessionInvalid(),
      refreshImpl: async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
        return { accessToken: "new-token" };
      },
    });
    await Promise.all([request("GET", "/parcels"), request("GET", "/parcels")]);
    assert.equal(state.refreshCalls, 1);
  });

  it("clears the session and rethrows 401 when the refresh token is dead", async () => {
    const { request, state } = harness({
      fetchImpl: async () => sessionInvalid(),
      refreshImpl: async () => null,
    });
    await assert.rejects(request("GET", "/parcels"), (err) => {
      assert.equal(err.status, 401);
      assert.equal(err.code, "SESSION_INVALID");
      return true;
    });
    assert.equal(state.refreshCalls, 1);
    assert.equal(state.expiredCalls, 1);
  });

  it("does not retry loop when the refreshed token is also rejected", async () => {
    let calls = 0;
    const { request, state } = harness({
      fetchImpl: async () => {
        calls += 1;
        return sessionInvalid();
      },
      refreshImpl: async () => ({ accessToken: "still-bad-token" }),
    });
    await assert.rejects(request("GET", "/parcels"), /Invalid or expired token/);
    assert.equal(calls, 2, "original + exactly one retry");
    assert.equal(state.refreshCalls, 1);
  });

  it("never refreshes for non-session errors or auth endpoints", async () => {
    const { request, state } = harness({
      fetchImpl: async (_url, opts) =>
        opts.method === "POST" && String(opts.body).includes("agent@mps.mw")
          ? fakeResponse(401, { error: { message: "Invalid credentials", code: "INVALID_CREDENTIALS" } })
          : fakeResponse(403, { error: { message: "License invalid", code: "LICENSE_INVALID" } }),
      refreshImpl: async () => ({ accessToken: "new-token" }),
    });
    await assert.rejects(request("POST", "/parcels", { licence: "bad" }), (err) => err.code === "LICENSE_INVALID");
    await assert.rejects(request("POST", "/auth/login", { email: "agent@mps.mw" }), (err) => err.code === "INVALID_CREDENTIALS");
    assert.equal(state.refreshCalls, 0);
  });

  it("surfaces network failures as NETWORK_ERROR without refreshing", async () => {
    const { request, state } = harness({
      fetchImpl: async () => {
        throw new TypeError("Network request failed");
      },
      refreshImpl: async () => ({ accessToken: "new-token" }),
    });
    await assert.rejects(request("GET", "/parcels"), (err) => err.code === "NETWORK_ERROR");
    assert.equal(state.refreshCalls, 0);
    assert.equal(state.expiredCalls, 0);
  });
});
