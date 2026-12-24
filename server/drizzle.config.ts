import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

/**
 * Drizzle schema push config. Dev workflow: `npm run db:push`.
 * Production migrations will replace push once the schema stabilizes.
 */
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      'postgres://yueju:yueju_dev@localhost:5432/yueju',
  },
});
