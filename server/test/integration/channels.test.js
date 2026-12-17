import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import { startHarness } from "./harness.js";

/**
 * USSD + WhatsApp channel adapters against a real seeded parcel:
 * menu flow, OTP issuance on a matching parcel phone, phone-mismatch
 * termination, and the WhatsApp webhook handshake/signature gate.
 * (The OTP-verified status path is covered by test/channels.test.js with a
 * stubbed chatbot; here the full chatbot issues a real OTP challenge.)
 */
process.env.WHATSAPP_VERIFY_TOKEN = "test-verify-token";
process.env.WHATSAPP_APP_SECRET = "test-app-secret";

let h;
let parcel;

before(async () => {
  h = await startHarness("channels");
  const created = await h.call("POST", "/parcels", { token: h.tokens.mpsAgent, body: h.parcelBody() });
  parcel = created.json.parcel;
});

after(async () => {
  await h.stop();
});

async function ussd(text) {
  const res = await fetch(`${h.base}/channels/ussd`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      sessionId: "sess-channels-1",
      phoneNumber: "+265992222222",
      serviceCode: "*384*1#",
      text,
    }),
  });
  return { status: res.status, text: await res.text() };
}

describe("USSD channel", () => {
  it("shows the menu, then tracking-ID and phone prompts", async () => {
    assert.match((await ussd("")).text, /^CON Welcome to DPCRIS/);
    assert.match((await ussd("1")).text, /^CON Enter tracking ID/);
    assert.match((await ussd(`1*${parcel.trackingId}`)).text, /^CON Enter the phone number on parcel/);
  });

  it("issues an OTP (CON) only when the phone matches the parcel", async () => {
    const ok = await ussd(`1*${parcel.trackingId}*${h.parcelBody().receiverPhone}`);
    assert.equal(ok.status, 200);
    assert.match(ok.text, /^CON I've sent a 6-digit verification code/);

    const mismatch = await ussd(`1*${parcel.trackingId}*+265700000000`);
    assert.match(mismatch.text, /^END That phone number doesn't match/);
  });

  it("ends with complaints help from the menu", async () => {
    const reply = await ussd("2");
    assert.match(reply.text, /^END Complaints:/);
    assert.ok(reply.text.length <= 182, "USSD responses stay within gateway limits");
  });
});

describe("WhatsApp channel", () => {
  it("completes the Meta verification handshake only with the configured token", async () => {
    const good = await fetch(
      `${h.base}/channels/whatsapp?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=CHALLENGE42`
    );
    assert.equal(good.status, 200);
    assert.equal(await good.text(), "CHALLENGE42");

    const bad = await fetch(
      `${h.base}/channels/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHALLENGE42`
    );
    assert.equal(bad.status, 403);
  });

  it("rejects webhook posts with a bad HMAC signature and accepts a valid one", async () => {
    const payload = {
      entry: [{
        changes: [{
          value: {
            messages: [{ from: "265992222222", id: "wamid.test", text: { body: `Where is ${parcel.trackingId}?` } }],
          },
        }],
      }],
    };
    const raw = JSON.stringify(payload);
    const signature = `sha256=${crypto.createHmac("sha256", "test-app-secret").update(raw).digest("hex")}`;

    const bad = await fetch(`${h.base}/channels/whatsapp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-hub-signature-256": "sha256=deadbeef" },
      body: raw,
    });
    assert.equal(bad.status, 401);

    const good = await fetch(`${h.base}/channels/whatsapp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-hub-signature-256": signature },
      body: raw,
    });
    assert.equal(good.status, 200);
    const json = await good.json();
    assert.equal(json.processed, 1);
    assert.equal(json.replies[0].stage, "awaiting_phone");
    assert.equal(json.replies[0].delivery, "mock", "no Meta credentials configured -> mock dispatcher");
  });
});
