import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().default('postgresql://civic_user:civic_password@localhost:5432/civic_db?schema=public'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev_access_secret_do_not_use_in_prod_12345'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev_refresh_secret_do_not_use_in_prod_12345'),
  JWT_ACCESS_EXPIRATION_SECONDS: z.coerce.number().default(900), // 15 mins
  JWT_REFRESH_EXPIRATION_SECONDS: z.coerce.number().default(604800), // 7 days
  BOT_WEBHOOK_SECRET: z.string().default('dev_bot_secret_hmac_key_12345'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./uploads'),
  DEFAULT_TENANT_ID: z.string().default('tenant_default_neelanchal'),
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((val) => {
      if (!val || val === 'false') return false;
      if (val === 'true') return true;
      const num = Number(val);
      if (!isNaN(num)) return num;
      return val;
    })
    .default('false')
});

export const env = envSchema.parse(process.env);
