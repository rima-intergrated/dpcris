import { AppNotification } from "../models/AppNotification.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination } from "../utils/pagination.js";

/** GET /notifications — the caller's own in-app notifications (newest first). */
export const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { userId: req.user._id };
  if (req.query.unreadOnly === "true") filter.readAt = null;

  const [items, total, unreadCount] = await Promise.all([
    AppNotification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AppNotification.countDocuments(filter),
    AppNotification.countDocuments({ userId: req.user._id, readAt: null }),
  ]);

  res.json({
    data: items,
    unreadCount,
    pagination: { page, limit, total, totalPages: total === 0 ? 1 : Math.ceil(total / limit) },
  });
});

/** GET /notifications/unread-count — light poll for the bell badge. */
export const unreadNotificationCount = asyncHandler(async (req, res) => {
  const count = await AppNotification.countDocuments({ userId: req.user._id, readAt: null });
  res.json({ count });
});

/** PATCH /notifications/:id/read — mark one of the caller's notifications read. */
export const markNotificationRead = asyncHandler(async (req, res) => {
  const notification = await AppNotification.findOne({ _id: req.params.id, userId: req.user._id });
  if (!notification) throw new ApiError(404, "Notification not found");
  if (!notification.readAt) {
    notification.readAt = new Date();
    await notification.save();
  }
  res.json({ notification });
});

/** POST /notifications/read-all — mark everything of the caller's read. */
export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const result = await AppNotification.updateMany(
    { userId: req.user._id, readAt: null },
    { $set: { readAt: new Date() } }
  );
  res.json({ updated: result.modifiedCount || 0 });
});
