import 'dotenv/config';
import path from 'node:path';

/** Central server configuration sourced from environment variables. */
export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgres://yueju:yueju_dev@localhost:5432/yueju',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me-in-production',
  /** Fixed verification code for dev; empty string disables the shortcut. */
  devFixedCode: process.env.DEV_FIXED_CODE ?? '123456',
  uploadDir: path.resolve(process.env.UPLOAD_DIR ?? './uploads'),
  /** Public base URL used to build absolute photo URLs. */
  publicUrl: process.env.PUBLIC_URL ?? 'http://localhost:3000',
} as const;

export function photoUrl(storageKey: string): string {
  return `${config.publicUrl}/uploads/${storageKey}`;
}
