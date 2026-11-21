import { Router } from 'express';
import {
  getOrgNodes,
  createOrgNode,
  getUsers,
  createUser,
  getAssignments,
  createAssignment,
  getCategories,
  createCategory,
  getSubtypes,
  createSubtype,
  getSettings,
  createSettingChangeRequest,
  approveSettingChangeRequest,
  getDevices,
  approveDevice,
  revokeDevice,
  createOrgNodeSchema,
  createUserSchema,
  createAssignmentSchema,
  createCategorySchema,
  createSubtypeSchema,
  createSettingChangeRequestSchema,
  approveChangeRequestSchema
} from './adminController.js';
import { validateRequest } from '../../middleware/validationMiddleware.js';
import { requireAuth, requireRoles } from '../../middleware/authMiddleware.js';
import { Role } from '@prisma/client';

const router = Router();

// Org Nodes
router.get('/admin/org-nodes', requireAuth, requireRoles(Role.SUPER_ADMIN, Role.COMMISSIONER), getOrgNodes);
router.post('/admin/org-nodes', requireAuth, requireRoles(Role.SUPER_ADMIN), validateRequest({ body: createOrgNodeSchema }), createOrgNode);

// Users
router.get('/admin/users', requireAuth, requireRoles(Role.SUPER_ADMIN, Role.COMMISSIONER, Role.WARD_OFFICER), getUsers);
router.post('/admin/users', requireAuth, requireRoles(Role.SUPER_ADMIN), validateRequest({ body: createUserSchema }), createUser);

// Assignments
router.get('/admin/assignments', requireAuth, requireRoles(Role.SUPER_ADMIN, Role.COMMISSIONER), getAssignments);
router.post('/admin/assignments', requireAuth, requireRoles(Role.SUPER_ADMIN), validateRequest({ body: createAssignmentSchema }), createAssignment);

// Categories & Subtypes
router.get('/admin/categories', requireAuth, getCategories);
router.post('/admin/categories', requireAuth, requireRoles(Role.SUPER_ADMIN), validateRequest({ body: createCategorySchema }), createCategory);
router.get('/admin/subtypes', requireAuth, getSubtypes);
router.post('/admin/subtypes', requireAuth, requireRoles(Role.SUPER_ADMIN), validateRequest({ body: createSubtypeSchema }), createSubtype);

// Settings
router.get('/admin/settings', requireAuth, requireRoles(Role.SUPER_ADMIN, Role.COMMISSIONER), getSettings);
router.post('/admin/settings/change-requests', requireAuth, requireRoles(Role.SUPER_ADMIN), validateRequest({ body: createSettingChangeRequestSchema }), createSettingChangeRequest);
router.post('/admin/settings/change-requests/:id/approve', requireAuth, requireRoles(Role.COMMISSIONER, Role.SUPER_ADMIN), validateRequest({ body: approveChangeRequestSchema }), approveSettingChangeRequest);

// Devices
router.get('/admin/devices', requireAuth, requireRoles(Role.SUPER_ADMIN, Role.COMMISSIONER, Role.WARD_OFFICER), getDevices);
router.post('/admin/devices/:id/approve', requireAuth, requireRoles(Role.SUPER_ADMIN, Role.WARD_OFFICER), approveDevice);
router.post('/admin/devices/:id/revoke', requireAuth, requireRoles(Role.SUPER_ADMIN, Role.WARD_OFFICER), revokeDevice);

export default router;
