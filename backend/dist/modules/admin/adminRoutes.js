"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const adminController_js_1 = require("./adminController.js");
const validationMiddleware_js_1 = require("../../middleware/validationMiddleware.js");
const authMiddleware_js_1 = require("../../middleware/authMiddleware.js");
const client_1 = require("@prisma/client");
const router = (0, express_1.Router)();
// Org Nodes
router.get('/admin/org-nodes', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN, client_1.Role.COMMISSIONER), adminController_js_1.getOrgNodes);
router.post('/admin/org-nodes', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN), (0, validationMiddleware_js_1.validateRequest)({ body: adminController_js_1.createOrgNodeSchema }), adminController_js_1.createOrgNode);
// Users
router.get('/admin/users', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN, client_1.Role.COMMISSIONER, client_1.Role.WARD_OFFICER), adminController_js_1.getUsers);
router.post('/admin/users', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN), (0, validationMiddleware_js_1.validateRequest)({ body: adminController_js_1.createUserSchema }), adminController_js_1.createUser);
// Assignments
router.get('/admin/assignments', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN, client_1.Role.COMMISSIONER), adminController_js_1.getAssignments);
router.post('/admin/assignments', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN), (0, validationMiddleware_js_1.validateRequest)({ body: adminController_js_1.createAssignmentSchema }), adminController_js_1.createAssignment);
// Categories & Subtypes
router.get('/admin/categories', authMiddleware_js_1.requireAuth, adminController_js_1.getCategories);
router.post('/admin/categories', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN), (0, validationMiddleware_js_1.validateRequest)({ body: adminController_js_1.createCategorySchema }), adminController_js_1.createCategory);
router.get('/admin/subtypes', authMiddleware_js_1.requireAuth, adminController_js_1.getSubtypes);
router.post('/admin/subtypes', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN), (0, validationMiddleware_js_1.validateRequest)({ body: adminController_js_1.createSubtypeSchema }), adminController_js_1.createSubtype);
// Settings
router.get('/admin/settings', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN, client_1.Role.COMMISSIONER), adminController_js_1.getSettings);
router.post('/admin/settings/change-requests', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN), (0, validationMiddleware_js_1.validateRequest)({ body: adminController_js_1.createSettingChangeRequestSchema }), adminController_js_1.createSettingChangeRequest);
router.post('/admin/settings/change-requests/:id/approve', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.COMMISSIONER, client_1.Role.SUPER_ADMIN), (0, validationMiddleware_js_1.validateRequest)({ body: adminController_js_1.approveChangeRequestSchema }), adminController_js_1.approveSettingChangeRequest);
// Devices
router.get('/admin/devices', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN, client_1.Role.COMMISSIONER, client_1.Role.WARD_OFFICER), adminController_js_1.getDevices);
router.post('/admin/devices/:id/approve', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN, client_1.Role.WARD_OFFICER), adminController_js_1.approveDevice);
router.post('/admin/devices/:id/revoke', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.SUPER_ADMIN, client_1.Role.WARD_OFFICER), adminController_js_1.revokeDevice);
exports.default = router;
