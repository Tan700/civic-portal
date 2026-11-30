import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 30000,
    fileParallelism: false,
    include: ['tests/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
    env: {
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/civic_db?schema=public&connection_limit=5',
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'development_access_secret_do_not_use_in_prod_min_32_chars',
      JWT_REFRESH_SECRET: 'development_refresh_secret_do_not_use_in_prod_min_32_chars',
      DEFAULT_TENANT_ID: 'tenant_default_neelanchal'
    }
  }
});
