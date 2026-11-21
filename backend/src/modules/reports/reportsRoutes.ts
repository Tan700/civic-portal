import { Router } from 'express';
import {
  createReport,
  getReportStatus,
  downloadReport,
  createReportSchema
} from './reportsController.js';
import { validateRequest } from '../../middleware/validationMiddleware.js';
import { requireAuth, requireRoles } from '../../middleware/authMiddleware.js';
import { idempotencyMiddleware } from '../../middleware/idempotencyMiddleware.js';
import { Role } from '@prisma/client';

const router = Router();

router.post(
  '/reports',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.DEPARTMENT_HEAD, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  validateRequest({ body: createReportSchema }),
  idempotencyMiddleware,
  createReport
);

router.get(
  '/reports/:id',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.DEPARTMENT_HEAD, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  getReportStatus
);

router.get(
  '/reports/:id/download',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.DEPARTMENT_HEAD, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  downloadReport
);

export default router;
