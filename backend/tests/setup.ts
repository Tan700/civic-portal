import dotenv from 'dotenv';
import { beforeAll } from 'vitest';
import { prisma } from '../src/db/client.js';
import { env } from '../src/config/env.js';

dotenv.config();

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
