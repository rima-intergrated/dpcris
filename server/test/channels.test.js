import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import {
  ChannelSessionStore,
  extractWhatsAppMessages,
  handleUssd,
  handleWhatsAppMessage,
  parseUssdText,
  truncateUssd,
  verifyWhatsAppSignature,
} from "../src/services/channel.service.js";

/**
 * Channel adapters are tested with a stubbed chatbot so the session/state
 * translation (USSD depth, WhatsApp conversation + token handling) is proven
 * independently of the OTP engine, which is covered by chatbot/tracking tests
 * and the channels integration test against a real parcel.
 */

const verifiedParcel = {
  trackingId: "MW-MPS-2026-000001",
  currentStatus: "IN_TRANSIT",
  slaStatus: "ON_TIME",
  originDistrict: "Lilongwe",
  destinationDistrict: "Blantyre",
  expectedDeliveryAt: "2026-12-20T08:00:00.000Z",
};

function stubChat(behavior) {
  const calls = [];
  const chat = async (input) => {
    calls.push(input);
    return behavior(input);
  };
  chat.calls = calls;
  return chat;
}

describe("USSD adapter", () => {
  it("walks menu -> tracking ID -> phone -> OTP -> status summary", async () => {
    const chat = stubChat((input) => {
      if (input.otpCode === "123456") {
        return { reply: "verified and on its way", verified: true, parcel: verifiedParcel };
      }
      if (input.phone) return { reply: "I've sent a 6-digit code by SMS.", otpRequired: true };
      return { reply: "ask phone", otpRequired: true };
    });

    assert.match(await handleUssd({ text: "" }, { chat }), /^CON Welcome to DPCRIS/);
    assert.match(await handleUssd({ text: "1" }, { chat }), /^CON Enter tracking ID/);
    assert.match(await handleUssd({ text: "1*MW-MPS-2026-000001" }, { chat }), /^CON Enter the phone number/);

    const otpStep = await handleUssd({ text: "1*MW-MPS-2026-000001*+265992222222" }, { chat });
    assert.match(otpStep, /^CON I've sent a 6-digit code/);
    assert.equal(chat.calls.at(-1).trackingId, "MW-MPS-2026-000001");
    assert.equal(chat.calls.at(-1).phone, "+265992222222");
    assert.equal(chat.calls.at(-1).otpCode, undefined, "OTP is issued before any code is entered");

    const done = await handleUssd({ text: "1*MW-MPS-2026-000001*+265992222222*123456" }, { chat });
    assert.match(done, /^END MW-MPS-2026-000001: IN TRANSIT · Lilongwe to Blantyre/);
    assert.equal(chat.calls.at(-1).otpCode, "123456");
  });

  it("ends the session (does not promise an OTP) when the phone does not match", async () => {
    const chat = stubChat(() => ({ reply: "That phone number doesn't match this parcel.", verified: false }));
    const reply = await handleUssd({ text: "1*MW-MPS-2026-000001*+265700000000" }, { chat });
    assert.match(reply, /^END That phone number doesn't match/);
  });

  it("offers complaints help and re-prompts on an invalid menu choice", async () => {
    assert.match(await handleUssd({ text: "2" }, {}), /^END Complaints:/);
    assert.match(await handleUssd({ text: "9" }, {}), /^CON Invalid choice\./);
  });

  it("parses gateway history and keeps every response within the USSD limit", async () => {
    assert.deepEqual(parseUssdText("1* MW-MPS-2026-000001 *+265 992222222"), ["1", "MW-MPS-2026-000001", "+265 992222222"]);
    assert.ok(truncateUssd("x".repeat(500)).length <= 182);
  });
});

describe("WhatsApp adapter", () => {
  it("extracts text messages from a Cloud API webhook payload", () => {
    const payload = {
      entry: [{
        changes: [{
          value: {
            messages: [
              { from: "265992222222", id: "wamid.1", text: { body: "Where is MW-MPS-2026-000001?" } },
              { from: "265111", id: "wamid.2", type: "image" },
            ],
          },
        }],
      }],
    };
    const messages = extractWhatsAppMessages(payload);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].from, "265992222222");
  });

  it("runs tracking ID -> phone -> OTP across separate messages and keeps the token server-side", async () => {
    const store = new ChannelSessionStore();
    const sent = [];
    const chat = stubChat((input) => {
      if (input.otpCode === "123456") {
        return { reply: "verified status", verified: true, trackingToken: "secret-token", parcel: verifiedParcel, session: { trackingId: input.trackingId }, language: "en" };
      }
      if (input.trackingToken === "secret-token") {
        return { reply: "still in transit", verified: true, session: { trackingId: input.trackingId }, language: "en" };
      }
      if (input.phone) return { reply: "code sent", otpRequired: true, session: { trackingId: input.trackingId }, language: "en" };
      return { reply: "please share your phone", otpRequired: true, session: { trackingId: input.trackingId }, language: "en" };
    });
    const deps = { chat, store, send: async (to, text) => { sent.push({ to, text }); return { mode: "mock", ok: true }; } };
    const from = "265992222222";

    const first = await handleWhatsAppMessage({ from, text: "Moni, where is MW-MPS-2026-000001?" }, deps);
    assert.equal(first.session.stage, "awaiting_phone");
    assert.ok(!JSON.stringify(first).includes("secret-token"));

    const second = await handleWhatsAppMessage({ from, text: "+265992222222" }, deps);
    assert.equal(second.session.stage, "awaiting_otp");
    assert.equal(chat.calls.at(-1).phone, "+265992222222");

    const third = await handleWhatsAppMessage({ from, text: "123456" }, deps);
    assert.equal(third.session.stage, "verified");
    assert.equal(chat.calls.at(-1).otpCode, "123456");
    assert.ok(!JSON.stringify(third).includes("secret-token"), "tracking token must never leave the server/store");
    assert.equal(store.get(from).trackingToken, "secret-token");

    const fourth = await handleWhatsAppMessage({ from, text: "Has it arrived?" }, deps);
    assert.equal(chat.calls.at(-1).trackingToken, "secret-token", "verified follow-ups reuse the stored token");
    assert.equal(sent.length, 4);
  });

  it("verifies Meta webhook HMAC signatures and rejects tampered bodies", () => {
    const body = Buffer.from(JSON.stringify({ hello: "world" }));
    const secret = "app-secret";
    const signature = `sha256=${crypto.createHmac("sha256", secret).update(body).digest("hex")}`;
    assert.equal(verifyWhatsAppSignature(body, signature, secret), true);
    assert.equal(verifyWhatsAppSignature(Buffer.from("{}"), signature, secret), false);
    assert.equal(verifyWhatsAppSignature(body, "sha256=deadbeef", secret), false);
    assert.equal(verifyWhatsAppSignature(body, signature, ""), false);
  });

  it("expires sessions after the TTL", async () => {
    const store = new ChannelSessionStore(-1);
    store.set("2651", { stage: "verified" });
    assert.equal(store.get("2651"), null);
  });
});
