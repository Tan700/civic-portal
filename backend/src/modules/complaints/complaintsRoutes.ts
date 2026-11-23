import { Router } from 'express';
import multer from 'multer';
import {
  listComplaints,
  getComplaintById,
  getTimeline,
  getEvidence,
  markSeen,
  assignComplaint,
  selfAcceptComplaint,
  checkin,
  resolveComplaint,
  cannotResolve,
  reviewResolution,
  forwardComplaint,
  respondForward,
  holdComplaint,
  resumeComplaint,
  closeComplaint,
  approveClosure,
  reopenComplaint,
  escalateComplaint,
  uploadEvidence,
  revealCitizenPhone,
  listComplaintsSchema,
  complaintIdParamSchema,
  assignSchema,
  checkinSchema,
  resolveSchema,
  cannotResolveSchema,
  reviewSchema,
  forwardSchema,
  forwardRespondSchema,
  holdSchema,
  closeSchema,
  closeApproveSchema,
  reopenSchema,
  escalateSchema,
  revealCitizenPhoneSchema
} from './complaintsController.js';
import { validateRequest } from '../../middleware/validationMiddleware.js';
import { requireAuth, requireRoles } from '../../middleware/authMiddleware.js';
import { idempotencyMiddleware } from '../../middleware/idempotencyMiddleware.js';
import { Role } from '@prisma/client';

const upload = multer({
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

const router = Router();

// Read endpoints
router.get('/complaints', requireAuth, validateRequest({ query: listComplaintsSchema }), listComplaints);
router.get('/complaints/:id', requireAuth, validateRequest({ params: complaintIdParamSchema }), getComplaintById);
router.get('/complaints/:id/timeline', requireAuth, validateRequest({ params: complaintIdParamSchema }), getTimeline);
router.get('/complaints/:id/evidence', requireAuth, validateRequest({ params: complaintIdParamSchema }), getEvidence);

// Action endpoints (with idempotency)
router.post(
  '/complaints/:id/seen',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.DEPARTMENT_HEAD),
  validateRequest({ params: complaintIdParamSchema }),
  idempotencyMiddleware,
  markSeen
);

router.post(
  '/complaints/:id/assign',
  requireAuth,
  requireRoles(Role.WARD_OFFICER),
  validateRequest({ params: complaintIdParamSchema, body: assignSchema }),
  idempotencyMiddleware,
  assignComplaint
);

router.post(
  '/complaints/:id/accept',
  requireAuth,
  requireRoles(Role.FIELD_OFFICER),
  validateRequest({ params: complaintIdParamSchema }),
  idempotencyMiddleware,
  selfAcceptComplaint
);

router.post(
  '/complaints/:id/checkin',
  requireAuth,
  requireRoles(Role.FIELD_OFFICER),
  validateRequest({ params: complaintIdParamSchema, body: checkinSchema }),
  idempotencyMiddleware,
  checkin
);

router.post(
  '/complaints/:id/resolve',
  requireAuth,
  requireRoles(Role.FIELD_OFFICER),
  validateRequest({ params: complaintIdParamSchema, body: resolveSchema }),
  idempotencyMiddleware,
  resolveComplaint
);

router.post(
  '/complaints/:id/cannot-resolve',
  requireAuth,
  requireRoles(Role.FIELD_OFFICER),
  validateRequest({ params: complaintIdParamSchema, body: cannotResolveSchema }),
  idempotencyMiddleware,
  cannotResolve
);

router.post(
  '/complaints/:id/review',
  requireAuth,
  requireRoles(Role.WARD_OFFICER),
  validateRequest({ params: complaintIdParamSchema, body: reviewSchema }),
  idempotencyMiddleware,
  reviewResolution
);

router.post(
  '/complaints/:id/forward',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN),
  validateRequest({ params: complaintIdParamSchema, body: forwardSchema }),
  idempotencyMiddleware,
  forwardComplaint
);

router.post(
  '/complaints/:id/forward/respond',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN),
  validateRequest({ params: complaintIdParamSchema, body: forwardRespondSchema }),
  idempotencyMiddleware,
  respondForward
);

router.post(
  '/complaints/:id/hold',
  requireAuth,
  requireRoles(Role.WARD_OFFICER),
  validateRequest({ params: complaintIdParamSchema, body: holdSchema }),
  idempotencyMiddleware,
  holdComplaint
);

router.post(
  '/complaints/:id/resume',
  requireAuth,
  requireRoles(Role.WARD_OFFICER),
  validateRequest({ params: complaintIdParamSchema }),
  idempotencyMiddleware,
  resumeComplaint
);

router.post(
  '/complaints/:id/close',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN),
  validateRequest({ params: complaintIdParamSchema, body: closeSchema }),
  idempotencyMiddleware,
  closeComplaint
);

router.post(
  '/complaints/:id/close/approve',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN),
  validateRequest({ params: complaintIdParamSchema, body: closeApproveSchema }),
  idempotencyMiddleware,
  approveClosure
);

router.post(
  '/complaints/:id/reopen',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN),
  validateRequest({ params: complaintIdParamSchema, body: reopenSchema }),
  idempotencyMiddleware,
  reopenComplaint
);

router.post(
  '/complaints/:id/escalate',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN),
  validateRequest({ params: complaintIdParamSchema, body: escalateSchema }),
  idempotencyMiddleware,
  escalateComplaint
);

router.post(
  '/complaints/:id/reveal-citizen-phone',
  requireAuth,
  requireRoles(Role.WARD_OFFICER, Role.ZONE_OFFICER, Role.COMMISSIONER, Role.SUPER_ADMIN),
  validateRequest({ params: complaintIdParamSchema, body: revealCitizenPhoneSchema }),
  revealCitizenPhone
);

// Evidence upload endpoint
router.post(
  '/complaints/:id/evidence',
  requireAuth,
  requireRoles(Role.FIELD_OFFICER, Role.WARD_OFFICER),
  validateRequest({ params: complaintIdParamSchema }),
  upload.single('file'),
  uploadEvidence
);

export default router;
