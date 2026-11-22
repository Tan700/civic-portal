"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const complaintsController_js_1 = require("./complaintsController.js");
const validationMiddleware_js_1 = require("../../middleware/validationMiddleware.js");
const authMiddleware_js_1 = require("../../middleware/authMiddleware.js");
const idempotencyMiddleware_js_1 = require("../../middleware/idempotencyMiddleware.js");
const client_1 = require("@prisma/client");
const upload = (0, multer_1.default)({
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});
const router = (0, express_1.Router)();
// Read endpoints
router.get('/complaints', authMiddleware_js_1.requireAuth, (0, validationMiddleware_js_1.validateRequest)({ query: complaintsController_js_1.listComplaintsSchema }), complaintsController_js_1.listComplaints);
router.get('/complaints/:id', authMiddleware_js_1.requireAuth, (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema }), complaintsController_js_1.getComplaintById);
router.get('/complaints/:id/timeline', authMiddleware_js_1.requireAuth, (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema }), complaintsController_js_1.getTimeline);
router.get('/complaints/:id/evidence', authMiddleware_js_1.requireAuth, (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema }), complaintsController_js_1.getEvidence);
// Action endpoints (with idempotency)
router.post('/complaints/:id/seen', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.WARD_OFFICER, client_1.Role.ZONE_OFFICER, client_1.Role.COMMISSIONER, client_1.Role.DEPARTMENT_HEAD), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.markSeen);
router.post('/complaints/:id/assign', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.WARD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.assignSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.assignComplaint);
router.post('/complaints/:id/accept', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.FIELD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.selfAcceptComplaint);
router.post('/complaints/:id/checkin', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.FIELD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.checkinSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.checkin);
router.post('/complaints/:id/resolve', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.FIELD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.resolveSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.resolveComplaint);
router.post('/complaints/:id/cannot-resolve', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.FIELD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.cannotResolveSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.cannotResolve);
router.post('/complaints/:id/review', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.WARD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.reviewSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.reviewResolution);
router.post('/complaints/:id/forward', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.WARD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.forwardSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.forwardComplaint);
router.post('/complaints/:id/hold', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.WARD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.holdSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.holdComplaint);
router.post('/complaints/:id/resume', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.WARD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.resumeComplaint);
router.post('/complaints/:id/close', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.WARD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.closeSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.closeComplaint);
router.post('/complaints/:id/reopen', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.WARD_OFFICER, client_1.Role.ZONE_OFFICER, client_1.Role.COMMISSIONER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.reopenSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.reopenComplaint);
router.post('/complaints/:id/reveal-citizen-phone', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.WARD_OFFICER, client_1.Role.ZONE_OFFICER, client_1.Role.COMMISSIONER, client_1.Role.SUPER_ADMIN), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema, body: complaintsController_js_1.revealCitizenPhoneSchema }), idempotencyMiddleware_js_1.idempotencyMiddleware, complaintsController_js_1.revealCitizenPhone);
// Evidence upload endpoint
router.post('/complaints/:id/evidence', authMiddleware_js_1.requireAuth, (0, authMiddleware_js_1.requireRoles)(client_1.Role.FIELD_OFFICER, client_1.Role.WARD_OFFICER), (0, validationMiddleware_js_1.validateRequest)({ params: complaintsController_js_1.complaintIdParamSchema }), upload.single('file'), complaintsController_js_1.uploadEvidence);
exports.default = router;
