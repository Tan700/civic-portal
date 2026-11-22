"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const zod_1 = require("zod");
dotenv_1.default.config();
const envSchema = zod_1.z.object({
    NODE_ENV: zod_1.z.enum(['development', 'test', 'production']).default('development'),
    PORT: zod_1.z.coerce.number().default(3000),
    DATABASE_URL: zod_1.z.string().default('postgresql://civic_user:civic_password@localhost:5432/civic_db?schema=public'),
    JWT_ACCESS_SECRET: zod_1.z.string().min(16).default('dev_access_secret_do_not_use_in_prod_12345'),
    JWT_REFRESH_SECRET: zod_1.z.string().min(16).default('dev_refresh_secret_do_not_use_in_prod_12345'),
    JWT_ACCESS_EXPIRATION_SECONDS: zod_1.z.coerce.number().default(900), // 15 mins
    JWT_REFRESH_EXPIRATION_SECONDS: zod_1.z.coerce.number().default(604800), // 7 days
    BOT_WEBHOOK_SECRET: zod_1.z.string().default('dev_bot_secret_hmac_key_12345'),
    STORAGE_DRIVER: zod_1.z.enum(['local', 's3']).default('local'),
    STORAGE_LOCAL_DIR: zod_1.z.string().default('./uploads'),
    DEFAULT_TENANT_ID: zod_1.z.string().default('tenant_default_neelanchal')
});
exports.env = envSchema.parse(process.env);
