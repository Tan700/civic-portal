import { Router } from 'express';
import { getAuditLog, getEventsStream } from './eventsController.js';
import { requireAuth, requireRoles } from '../../middleware/authMiddleware.js';
import { Role } from '@prisma/client';

const router = Router();

router.get(
  '/audit-log',
  requireAuth,
  requireRoles(Role.AUDITOR, Role.SUPER_ADMIN, Role.COMMISSIONER),
  getAuditLog
);

router.get(
  '/events/stream',
  requireAuth,
  getEventsStream
);

export default router;
