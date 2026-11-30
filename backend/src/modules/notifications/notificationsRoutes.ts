import { Router } from 'express';
import {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead
} from './notificationsController.js';
import { requireAuth } from '../../middleware/authMiddleware.js';

const router = Router();

router.get('/notifications', requireAuth, listNotifications);
router.patch('/notifications/:id/read', requireAuth, markNotificationRead);
router.post('/notifications/read-all', requireAuth, markAllNotificationsRead);

export default router;
