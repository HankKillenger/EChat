import { createMiddleware } from 'hono/factory';
import { sign, verify } from 'hono/jwt';
import { config } from './config.js';

/** Hono env extension: authenticated user id. */
export type AppEnv = {
  Variables: { userId: string };
};

/** Issues a JWT for a user; sub = user id, exp = 30 days. */
export async function issueToken(userId: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return sign(
    { sub: userId, iat: now, exp: now + 60 * 60 * 24 * 30 },
    config.jwtSecret,
    'HS256',
  );
}

/** Requires a valid Bearer token; sets userId into context. */
export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return c.json({ error: 'unauthorized' }, 401);
  try {
    const payload = await verify(token, config.jwtSecret, 'HS256');
    const userId = payload.sub as string;
    if (!userId) return c.json({ error: 'unauthorized' }, 401);
    c.set('userId', userId);
  } catch {
    return c.json({ error: 'unauthorized' }, 401);
  }
  await next();
});
