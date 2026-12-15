import { Notification } from "../models/Notification.js";
import { NOTIFICATION_CHANNELS, NOTIFICATION_STATUS, PARCEL_STATUS } from "../utils/constants.js";
import crypto from "crypto";

const TEMPLATE_BY_STATUS = {
  [PARCEL_STATUS.ARRIVED]: "PARCEL_ARRIVED",
  [PARCEL_STATUS.COLLECTED]: "PARCEL_COLLECTED",
};

/**
 * Mock multi-channel dispatcher (Layer 4 preview, wired in Phase 2 so the
 * event pipeline is complete end-to-end).
 * - Only fires for ARRIVED / COLLECTED.
 * - Consent gate: without explicit consent, records are created with
 *   SKIPPED_NO_CONSENT and nothing is "sent".
 * - Channels: SMS + WhatsApp to receiverPhone, Email when receiverEmail present.
 * Failures are swallowed (logged) so notifications never break parcel events.
 */
export async function dispatchParcelStatusNotification(parcel, eventType) {
  const templateKey = TEMPLATE_BY_STATUS[eventType];
  if (!templateKey || !parcel) return [];

  const consentChecked = true;
  const hasConsent = Boolean(parcel.notificationConsent);
  const payloadBase = {
    trackingId: parcel.trackingId,
    status: eventType,
    destination: parcel.destination,
  };

  const attempts = [
    { channel: NOTIFICATION_CHANNELS.SMS, recipient: parcel.receiverPhone },
    { channel: NOTIFICATION_CHANNELS.WHATSAPP, recipient: parcel.receiverPhone },
  ];
  if (parcel.receiverEmail) {
    attempts.push({ channel: NOTIFICATION_CHANNELS.EMAIL, recipient: parcel.receiverEmail });
  }

  const created = [];
  for (const attempt of attempts) {
    if (!attempt.recipient) continue;
    try {
      const record = await Notification.create({
        parcelId: parcel._id,
        operatorId: parcel.operatorId,
        channel: attempt.channel,
        recipient: attempt.recipient,
        templateKey,
        payload: payloadBase,
        status: hasConsent ? NOTIFICATION_STATUS.SENT : NOTIFICATION_STATUS.SKIPPED_NO_CONSENT,
        consentChecked,
        providerRef: hasConsent ? `mock-${crypto.randomBytes(4).toString("hex")}` : null,
        sentAt: hasConsent ? new Date() : null,
      });
      created.push(record);
    } catch (err) {
      console.error("[notification] dispatch failed:", err.message);
    }
  }
  return created;
}
