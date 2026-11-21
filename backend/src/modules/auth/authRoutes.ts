import { Router } from 'express';
import {
  requestOtp,
  verifyOtp,
  refreshTokenHandler,
  logout,
  getMe,
  updatePreferences,
  registerDevice,
  requestOtpSchema,
  verifyOtpSchema,
  refreshSchema,
  preferencesSchema,
  registerDeviceSchema
} from './authController.js';
import { validateRequest } from '../../middleware/validationMiddleware.js';
import { requireAuth, requireRoles } from '../../middleware/authMiddleware.js';
import { Role } from '@prisma/client';

const router = Router();

// Public auth endpoints
router.post('/auth/otp/request', validateRequest({ body: requestOtpSchema }), requestOtp);
router.post('/auth/otp/verify', validateRequest({ body: verifyOtpSchema }), verifyOtp);
router.post('/auth/refresh', validateRequest({ body: refreshSchema }), refreshTokenHandler);

// Protected identity endpoints
router.post('/auth/logout', requireAuth, logout);
router.get('/me', requireAuth, getMe);
router.patch('/me/preferences', requireAuth, validateRequest({ body: preferencesSchema }), updatePreferences);
router.post(
  '/devices/register',
  requireAuth,
  requireRoles(Role.FIELD_OFFICER, Role.WARD_OFFICER),
  validateRequest({ body: registerDeviceSchema }),
  registerDevice
);

export default router;
