import { Router } from 'express';
import {
  listFlags,
  getFlagById,
  resolveFlag,
  listAudits,
  recordAuditResult,
  resolveFlagSchema,
  auditResultSchema
} from './integrityController.js';
import { validateRequest } from '../../middleware/validationMiddleware.js';
import { idempotencyMiddleware } from '../../middleware/idempotencyMiddleware.js';
import { requireAuth, requireRoles } from '../../middleware/authMiddleware.js';
import { Role } from '@prisma/client';

const router = Router();

router.get(
  '/flags',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  listFlags
);

router.get(
  '/flags/:id',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  getFlagById
);

router.post(
  '/flags/:id/resolve',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.WARD_OFFICER, Role.SUPER_ADMIN),
  validateRequest({ body: resolveFlagSchema }),
  idempotencyMiddleware,
  resolveFlag
);

router.get(
  '/audits',
  requireAuth,
  requireRoles(Role.AUDITOR, Role.COMMISSIONER, Role.ZONE_OFFICER, Role.WARD_OFFICER, Role.SUPER_ADMIN),
  listAudits
);

router.post(
  '/audits/:id/result',
  requireAuth,
  requireRoles(Role.AUDITOR),
  validateRequest({ body: auditResultSchema }),
  idempotencyMiddleware,
  recordAuditResult
);

export default router;
