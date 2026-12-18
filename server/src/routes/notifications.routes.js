import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireAudience } from "../middleware/authorize.js";
import { TOKEN_AUDIENCES } from "../utils/constants.js";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  unreadNotificationCount,
} from "../controllers/notifications.controller.js";

const router = Router();

// In-app notification centre is a web (Command Centre) surface; each user
// only ever sees their own notifications (scoped by userId in controllers).
router.use(requireAuth, requireAudience(TOKEN_AUDIENCES.WEB));
router.get("/", listNotifications);
router.get("/unread-count", unreadNotificationCount);
router.patch("/:id/read", markNotificationRead);
router.post("/read-all", markAllNotificationsRead);

export default router;
