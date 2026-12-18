import { GuardrailAction } from "../models/GuardrailAction.js";
import { ApiError } from "../utils/ApiError.js";
import { LICENSE_STATUS, SLA_STATUS } from "../utils/constants.js";
import { recordAudit } from "./audit.service.js";
import { AUDIT_ACTIONS, APP_NOTIFICATION_TYPES } from "../utils/constants.js";
import { notifyMacraUsers, notifyOperatorAdmins, notifySafely } from "./appNotification.service.js";

/**
 * Explainable guardrail evaluation (prototype of Layer 5 engine).
 * Every action is persisted with human-readable reasoning and audited.
 * Deduped per parcel+ruleKey while a TRIGGERED action is outstanding.
 */
export async function evaluateParcelGuardrails(parcel, slaMeta = {}, { req = null } = {}) {
  const created = [];

  const maybeCreate = async (fields) => {
    if (parcel._id) {
      const existing = await GuardrailAction.findOne({
        parcelId: parcel._id,
        ruleKey: fields.ruleKey,
        status: "TRIGGERED",
      });
      if (existing) return null;
    }
    const action = await GuardrailAction.create({
      parcelId: parcel._id,
      operatorId: parcel.operatorId,
      aiMode: "RULE_ENGINE",
      ...fields,
    });
    created.push(action);
    await recordAudit({
      req,
      actorType: "AI_GUARDRAIL",
      actorLabel: "guardrail-engine",
      operatorId: parcel.operatorId,
      action: AUDIT_ACTIONS.AI_GUARDRAIL_TRIGGERED,
      entityType: "Parcel",
      entityId: parcel.trackingId,
      severity: fields.severity === "CRITICAL" || fields.severity === "HIGH" ? "WARN" : "INFO",
      summary: `${fields.ruleKey}: ${fields.triggerReason}`,
      after: { guardrailActionId: String(action._id), actionTaken: fields.actionTaken },
    });

    // In-app notifications: MACRA sees high/critical escalations; the parcel's
    // operator admins see every triggered guardrail for their tenant.
    const notifyArgs = {
      type: APP_NOTIFICATION_TYPES.GUARDRAIL,
      title: `${fields.ruleKey} — ${parcel.trackingId}`,
      body: fields.triggerReason,
      link: "/guardrails",
      entityType: "GuardrailAction",
      entityId: action._id,
      operatorId: parcel.operatorId,
    };
    if (fields.severity === "HIGH" || fields.severity === "CRITICAL") {
      await notifySafely(notifyMacraUsers(notifyArgs));
    }
    await notifySafely(notifyOperatorAdmins(parcel.operatorId, notifyArgs));
    return action;
  };

  // Unlicensed operation snapshot (historical imports / overrides).
  if (parcel.operatorLicenseStatusSnapshot && parcel.operatorLicenseStatusSnapshot !== LICENSE_STATUS.VALID) {
    await maybeCreate({
      ruleKey: "UNLICENSED_OPERATOR",
      severity: "CRITICAL",
      triggerReason: `Parcel ${parcel.trackingId} was captured under operator license status ${parcel.operatorLicenseStatusSnapshot} (license ${parcel.operatorLicenseNumberSnapshot}).`,
      triggerSnapshot: {
        licenseStatusSnapshot: parcel.operatorLicenseStatusSnapshot,
        licenseNumberSnapshot: parcel.operatorLicenseNumberSnapshot,
      },
      actionTaken: "ESCALATED_TO_MACRA_OFFICER",
    });
  }

  const rule = slaMeta.rule || null;
  if (slaMeta.slaStatus === SLA_STATUS.DELAYED) {
    const escalateAfter = Number(rule?.ruleConfig?.escalateAfterHoursOverdue ?? 24);
    const overdue = Number(slaMeta.hoursOverdue ?? 0);
    if (overdue > escalateAfter) {
      await maybeCreate({
        ruleKey: "SLA_SEVERE_BREACH_ESCALATE",
        severity: "HIGH",
        triggerReason: `Parcel ${parcel.trackingId} is ${overdue}h overdue (escalation threshold ${escalateAfter}h) on ${parcel.originDistrict} to ${parcel.destinationDistrict} (${parcel.serviceType}).`,
        triggerSnapshot: {
          hoursOverdue: overdue,
          expectedDeliveryAt: slaMeta.expectedDeliveryAt,
          maxTransitHours: rule?.maxTransitHours ?? null,
        },
        actionTaken: "ESCALATED_TO_MACRA_OFFICER",
      });
    } else {
      await maybeCreate({
        ruleKey: "SLA_MINOR_DELAY_TRACE",
        severity: "MEDIUM",
        triggerReason: `Parcel ${parcel.trackingId} is ${overdue}h overdue but within the ${escalateAfter}h escalation threshold; automated trace opened.`,
        triggerSnapshot: {
          hoursOverdue: overdue,
          expectedDeliveryAt: slaMeta.expectedDeliveryAt,
          maxTransitHours: rule?.maxTransitHours ?? null,
        },
        actionTaken: "AUTO_TRACE_CREATED",
      });
    }
  } else if (slaMeta.slaStatus === SLA_STATUS.AT_RISK) {
    await maybeCreate({
      ruleKey: "SLA_AT_RISK_MONITOR",
      severity: "LOW",
      triggerReason: `Parcel ${parcel.trackingId} has consumed ${slaMeta.elapsedPct ?? "?"}% of its transit budget and is AT_RISK.`,
      triggerSnapshot: {
        elapsedPct: slaMeta.elapsedPct,
        elapsedHours: slaMeta.elapsedHours,
        expectedDeliveryAt: slaMeta.expectedDeliveryAt,
      },
      actionTaken: "AUTOMATED_MONITORING",
    });
  }

  return created;
}

/**
 * Human override (Layer 5): a MACRA officer deliberately stands down an
 * automated guardrail action. The original trigger remains visible; the
 * override (actor, reason, timestamp) is appended to the same record and
 * mirrored into the immutable audit log.
 */
export async function overrideGuardrailAction(action, { user, reason, req = null }) {
  if (action.status === "OVERRIDDEN") {
    const err = new ApiError(409, "This guardrail action has already been overridden");
    err.code = "ALREADY_OVERRIDDEN";
    throw err;
  }
  if (action.status === "RESOLVED") {
    const err = new ApiError(409, "This guardrail action is already resolved");
    err.code = "ALREADY_RESOLVED";
    throw err;
  }
  const before = { status: action.status, humanOverride: action.humanOverride };
  action.status = "OVERRIDDEN";
  action.humanOverride = true;
  action.overrideReason = reason;
  action.overriddenById = user?._id || null;
  action.overriddenAt = new Date();
  await action.save();

  await recordAudit({
    req,
    actorType: "USER",
    actorUserId: user?._id || null,
    operatorId: action.operatorId,
    action: AUDIT_ACTIONS.AI_GUARDRAIL_OVERRIDDEN,
    entityType: "GuardrailAction",
    entityId: String(action._id),
    severity: "WARN",
    summary: `Human override of ${action.ruleKey} by ${user?.email || "MACRA officer"}: ${reason}`,
    before,
    after: {
      status: action.status,
      humanOverride: true,
      overrideReason: reason,
      overriddenById: action.overriddenById ? String(action.overriddenById) : null,
      ruleKey: action.ruleKey,
    },
  });
  return action;
}

/** Resolve a triggered guardrail (issue handled / trace closed) without an override finding. */
export async function resolveGuardrailAction(action, { user, notes = null, req = null }) {
  if (action.status !== "TRIGGERED") {
    const err = new ApiError(409, `Guardrail action in status ${action.status} cannot be resolved`);
    err.code = "NOT_TRIGGERED";
    throw err;
  }
  const before = { status: action.status };
  action.status = "RESOLVED";
  if (notes) action.overrideReason = notes;
  await action.save();
  await recordAudit({
    req,
    actorType: "USER",
    actorUserId: user?._id || null,
    operatorId: action.operatorId,
    action: AUDIT_ACTIONS.SYSTEM,
    entityType: "GuardrailAction",
    entityId: String(action._id),
    summary: `Guardrail ${action.ruleKey} resolved by ${user?.email || "MACRA officer"}${notes ? `: ${notes}` : ""}`,
    before,
    after: { status: action.status, ruleKey: action.ruleKey },
  });
  return action;
}

