import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { requestLogger } from './middleware/requestLogger.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './modules/auth/authRoutes.js';
import complaintsRoutes from './modules/complaints/complaintsRoutes.js';
import analyticsRoutes from './modules/analytics/analyticsRoutes.js';
import integrityRoutes from './modules/integrity/integrityRoutes.js';
import adminRoutes from './modules/admin/adminRoutes.js';
import reportsRoutes from './modules/reports/reportsRoutes.js';
import eventsRoutes from './modules/events/eventsRoutes.js';
import botRoutes from './modules/integrations/botRoutes.js';
import configRoutes from './modules/config/configRoutes.js';
import wardsRoutes from './modules/wards/wardsRoutes.js';
import notificationsRoutes from './modules/notifications/notificationsRoutes.js';
import { storageService } from './services/storageService.js';
import { env } from './config/env.js';

export function createApp(): Express {
  const app = express();

  // Configure trust proxy from environment (default false, or boolean/hop count/subnet)
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(requestLogger);

  // Health check
  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', time: new Date().toISOString() });
  });

  // Storage download endpoint for signed URLs
  app.get('/api/v1/storage/:key', (req, res, next) => {
    try {
      const stream = storageService.getFileStream(req.params.key);
      res.setHeader('Content-Type', 'image/jpeg');
      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  });

  // Mount API modules under /api/v1
  const apiRouter = express.Router();
  apiRouter.use(authRoutes);
  apiRouter.use(complaintsRoutes);
  apiRouter.use(analyticsRoutes);
  apiRouter.use(integrityRoutes);
  apiRouter.use(adminRoutes);
  apiRouter.use(reportsRoutes);
  apiRouter.use(eventsRoutes);
  apiRouter.use(botRoutes);
  apiRouter.use(configRoutes);
  apiRouter.use(wardsRoutes);
  apiRouter.use(notificationsRoutes);

  app.use('/api/v1', apiRouter);

  // Error handling
  app.use(errorHandler);

  return app;
}
