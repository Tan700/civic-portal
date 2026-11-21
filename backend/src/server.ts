import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';

const app = createApp();

app.listen(env.PORT, () => {
  logger.info({
    msg: `Municipal civic complaint platform backend running on port ${env.PORT}`,
    environment: env.NODE_ENV
  });
});
