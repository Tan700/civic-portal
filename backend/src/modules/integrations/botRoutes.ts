import { Router } from 'express';
import {
  createBotComplaint,
  recordMessageStatus,
  recordCitizenConfirmation,
  botComplaintSchema,
  messageStatusSchema,
  citizenConfirmationSchema
} from './botController.js';
import { validateRequest } from '../../middleware/validationMiddleware.js';
import { idempotencyMiddleware } from '../../middleware/idempotencyMiddleware.js';

const router = Router();

// Service-to-service bot integration
router.post(
  '/integrations/bot/complaints',
  idempotencyMiddleware,
  validateRequest({ body: botComplaintSchema }),
  createBotComplaint
);

router.post(
  '/integrations/bot/message-status',
  validateRequest({ body: messageStatusSchema }),
  recordMessageStatus
);

router.post(
  '/integrations/bot/citizen-confirmation',
  validateRequest({ body: citizenConfirmationSchema }),
  recordCitizenConfirmation
);

export default router;
