import { Router } from 'express';
import {
  getOverview,
  getAgeing,
  getWardLeague,
  getOfficers,
  getHotspots,
  getSla
} from './analyticsController.js';
import { requireAuth, requireRoles } from '../../middleware/authMiddleware.js';
import { Role } from '@prisma/client';

const router = Router();

router.get(
  '/analytics/overview',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.DEPARTMENT_HEAD, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  getOverview
);

router.get(
  '/analytics/ageing',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.DEPARTMENT_HEAD, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  getAgeing
);

router.get(
  '/analytics/ward-league',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.DEPARTMENT_HEAD, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  getWardLeague
);

router.get(
  '/analytics/officers',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.DEPARTMENT_HEAD, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  getOfficers
);

router.get(
  '/analytics/hotspots',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.DEPARTMENT_HEAD, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  getHotspots
);

router.get(
  '/analytics/sla',
  requireAuth,
  requireRoles(Role.COMMISSIONER, Role.ZONE_OFFICER, Role.DEPARTMENT_HEAD, Role.WARD_OFFICER, Role.AUDITOR, Role.SUPER_ADMIN),
  getSla
);

export default router;
