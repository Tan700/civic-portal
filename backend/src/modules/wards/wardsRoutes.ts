import { Router } from 'express';
import { getForwardTargets, getFieldOfficers } from './wardsController.js';
import { requireAuth, requireRoles } from '../../middleware/authMiddleware.js';
import { Role } from '@prisma/client';

const router = Router();

// Wards lookup endpoints
router.get(
  '/wards/forward-targets',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN),
  getForwardTargets
);

router.get(
  '/wards/:wardId/field-officers',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN),
  getFieldOfficers
);

export default router;
