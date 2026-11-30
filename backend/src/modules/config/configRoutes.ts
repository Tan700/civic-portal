import { Router } from 'express';
import { getClientConfig, getReferenceData, getBranding } from './configController.js';
import { requireAuth } from '../../middleware/authMiddleware.js';

const router = Router();

// Authenticated config & reference data
router.get('/config/client', requireAuth, getClientConfig);
router.get('/reference-data', requireAuth, getReferenceData);

// Public unauthenticated branding
router.get('/branding', getBranding);

export default router;
