import { AppNotification } from "../models/AppNotification.js";
import { User } from "../models/User.js";
import { USER_ROLES, USER_STATUS } from "../utils/constants.js";

/**
 * In-app notifications (bell/panel). Best-effort by design: call sites wrap
 * these with notifySafely() so a notification failure never breaks the main
 * action (parcel event, complaint, application) that triggered it.
 */

export function notifySafely(promise) {
  return Promise.resolve(promise).catch((err) => {
    console.error("[app-notification]", err?.message || err);
    return 0;
  });
}

export async function notifyUsers({ userIds, type, title, body, link, entityType, entityId, operatorId, excludeUserId }) {
  const excluded = excludeUserId ? String(excludeUserId) : null;
  const ids = [...new Set((userIds || []).filter(Boolean).map(String))].filter((id) => id !== excluded);
  if (!ids.length) return 0;
  const docs = ids.map((userId) => ({
    userId,
    operatorId: operatorId || null,
    type,
    title,
    body: String(body || "").slice(0, 500),
    link: link || null,
    entityType: entityType || null,
    entityId: entityId ? String(entityId) : null,
  }));
  await AppNotification.insertMany(docs);
  return docs.length;
}

export async function notifyMacraUsers(args) {
  const users = await User.find(
    { role: { $in: [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER] }, status: USER_STATUS.ACTIVE },
    { _id: 1 }
  ).lean();
  return notifyUsers({ ...args, userIds: users.map((u) => u._id) });
}

export async function notifyOperatorAdmins(operatorId, args) {
  if (!operatorId) return 0;
  const users = await User.find(
    { role: USER_ROLES.OPERATOR_ADMIN, operatorId, status: USER_STATUS.ACTIVE },
    { _id: 1 }
  ).lean();
  return notifyUsers({ ...args, userIds: users.map((u) => u._id) });
}
