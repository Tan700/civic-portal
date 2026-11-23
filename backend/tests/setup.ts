import fs from 'fs';
import os from 'os';
import path from 'path';
import dotenv from 'dotenv';
import { beforeAll, afterAll } from 'vitest';
import { prisma } from '../src/db/client.js';
import { env } from '../src/config/env.js';

dotenv.config();

// Create temporary directory for test uploads
const testUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'civic-test-uploads-'));
process.env.STORAGE_LOCAL_DIR = testUploadDir;

const demoTenantId = env.DEFAULT_TENANT_ID || 'tenant_default_neelanchal';

beforeAll(async () => {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: demoTenantId }
    });
    if (!tenant) {
      throw new Error('Database is not seeded. Run: npm run db:fresh');
    }
  } catch (err: any) {
    if (err?.message === 'Database is not seeded. Run: npm run db:fresh') {
      throw err;
    }
    throw new Error('Database is not seeded. Run: npm run db:fresh');
  }
});

afterAll(async () => {
  try {
    await prisma.$disconnect();
  } catch (err) {
    console.error('Failed to disconnect prisma:', err);
  }
  try {
    if (fs.existsSync(testUploadDir)) {
      fs.rmSync(testUploadDir, { recursive: true, force: true });
    }
  } catch (err) {
    console.error('Failed to clean up test upload directory:', err);
  }
});
