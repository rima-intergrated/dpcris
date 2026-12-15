import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectIntent, detectLanguage } from "../src/services/chatbot.service.js";
import {
  extractTrackingId,
  matchPhoneRole,
  normalizePhoneKey,
} from "../src/services/tracking.service.js";

describe("detectLanguage", () => {
  it("detects Chichewa", () => {
    assert.equal(detectLanguage("Moni, phukusi langa lafika?"), "ny");
    assert.equal(detectLanguage("Zikomo kwambiri"), "ny");
  });
  it("defaults to English", () => {
    assert.equal(detectLanguage("Hello, has my parcel arrived?"), "en");
  });
});

describe("detectIntent", () => {
  it("classifies greetings", () => {
    assert.equal(detectIntent("Moni"), "greeting");
    assert.equal(detectIntent("Hello there"), "greeting");
  });
  it("classifies status and arrival questions in both languages", () => {
    assert.equal(detectIntent("Where is my parcel MW-MPS-2026-000001?"), "status_query");
    assert.equal(detectIntent("Kodi phukusi langa lafika?"), "arrived_question");
    assert.equal(detectIntent("Has it been delayed?"), "delayed_question");
  });
});

describe("extractTrackingId", () => {
  it("extracts IDs case-insensitively from free text", () => {
    assert.equal(extractTrackingId("track mw-mps-2026-000042 please"), "MW-MPS-2026-000042");
    assert.equal(extractTrackingId("no id here"), null);
  });
});

describe("phone matching (tracking identity)", () => {
  it("normalizes +265 / 0 / bare formats to one key", () => {
    assert.equal(normalizePhoneKey("+265 881 234 567"), normalizePhoneKey("0881234567"));
    assert.equal(normalizePhoneKey("881234567"), "881234567");
  });
  it("matches receiver then sender", () => {
    const parcel = { receiverPhone: "+265991234567", senderPhone: "+265881234567" };
    assert.equal(matchPhoneRole(parcel, "0991234567"), "receiver");
    assert.equal(matchPhoneRole(parcel, "265881234567"), "sender");
    assert.equal(matchPhoneRole(parcel, "+265700000000"), null);
  });
});
