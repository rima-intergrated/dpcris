import { Notification } from "../models/Notification.js";
import { NOTIFICATION_CHANNELS, NOTIFICATION_STATUS, PARCEL_STATUS } from "../utils/constants.js";
import { env } from "../config/env.js";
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

const OPERATOR_APPLICATION_TEMPLATES = {
  SUBMITTED: "OPERATOR_APPLICATION_RECEIVED",
  UNDER_REVIEW: "OPERATOR_APPLICATION_UNDER_REVIEW",
  APPROVED: "OPERATOR_APPLICATION_APPROVED",
  REJECTED: "OPERATOR_APPLICATION_REJECTED",
  CONVERTED: "OPERATOR_APPLICATION_CONVERTED",
};

/**
 * Mock notification for operator-application lifecycle updates, sent to the
 * applicant's own contact channels. Records reference + status only.
 */
export async function dispatchOperatorApplicationNotification(application) {
  const templateKey = OPERATOR_APPLICATION_TEMPLATES[application?.status];
  if (!templateKey || !application) return [];
  if (env.notificationMode === "mock" && env.nodeEnv !== "production") {
    console.log(`[notification:mock] ${templateKey} for ${application.reference} -> ${application.contactEmail}`);
  }
  const attempts = [{ channel: NOTIFICATION_CHANNELS.EMAIL, recipient: application.contactEmail }];
  if (application.contactPhone) {
    attempts.push({ channel: NOTIFICATION_CHANNELS.SMS, recipient: application.contactPhone });
    attempts.push({ channel: NOTIFICATION_CHANNELS.WHATSAPP, recipient: application.contactPhone });
  }
  const created = [];
  for (const attempt of attempts) {
    if (!attempt.recipient) continue;
    try {
      const record = await Notification.create({
        parcelId: null,
        operatorId: application.convertedOperatorId || null,
        channel: attempt.channel,
        recipient: attempt.recipient,
        templateKey,
        payload: { reference: application.reference, status: application.status },
        status: NOTIFICATION_STATUS.SENT,
        consentChecked: true,
        providerRef: `mock-${crypto.randomBytes(4).toString("hex")}`,
        sentAt: new Date(),
      });
      created.push(record);
    } catch (err) {
      console.error("[notification] operator-application dispatch failed:", err.message);
    }
  }
  return created;
}

const ACCOUNT_LINK_TEMPLATES = {
  invite: "USER_INVITE_LINK",
  reset: "PASSWORD_RESET_LINK",
};

/**
 * Deliver an invite/password-reset link via the mock email/SMS/WhatsApp
 * dispatcher. The raw link is NEVER stored in the Notification payload —
 * only channels, recipient, template and expiry are recorded (the admin UI
 * also returns the link once for manual sharing). In mock mode outside
 * production the link is logged server-side, mirroring the MFA devCode
 * affordance. Failures are swallowed so account flows never break.
 */
export async function dispatchAccountLinkNotification({ user, link, kind, expiresAt }) {
  const templateKey = ACCOUNT_LINK_TEMPLATES[kind];
  if (!templateKey || !user) return [];
  if (env.notificationMode === "mock" && env.nodeEnv !== "production") {
    console.log(`[notification:mock] ${kind} link for ${user.email}: ${link}`);
  }
  const attempts = [{ channel: NOTIFICATION_CHANNELS.EMAIL, recipient: user.email }];
  if (user.phone) {
    attempts.push({ channel: NOTIFICATION_CHANNELS.SMS, recipient: user.phone });
    attempts.push({ channel: NOTIFICATION_CHANNELS.WHATSAPP, recipient: user.phone });
  }
  const created = [];
  for (const attempt of attempts) {
    if (!attempt.recipient) continue;
    try {
      const record = await Notification.create({
        parcelId: null,
        operatorId: user.operatorId || null,
        channel: attempt.channel,
        recipient: attempt.recipient,
        templateKey,
        payload: { kind, expiresAt: expiresAt || null },
        status: NOTIFICATION_STATUS.SENT,
        consentChecked: true,
        providerRef: `mock-${crypto.randomBytes(4).toString("hex")}`,
        sentAt: new Date(),
      });
      created.push(record);
    } catch (err) {
      console.error("[notification] account-link dispatch failed:", err.message);
    }
  }
  return created;
}
