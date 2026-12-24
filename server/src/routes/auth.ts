import { Hono } from 'hono';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { authMiddleware, issueToken, type AppEnv } from '../auth.js';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { newId } from '../lib/utils.js';
import type { User } from '@yueju/shared';

/**
 * Phone-number auth. MVP uses a fixed verification code for development
 * (DEV_FIXED_CODE); a real SMS provider plugs in behind requestCode().
 */
const requestCodeSchema = z.object({
  phone: z.string().regex(/^1\d{10}$/, '手机号格式不正确'),
});

const loginSchema = z.object({
  phone: z.string().regex(/^1\d{10}$/, '手机号格式不正确'),
  code: z.string().min(4).max(6),
  nickname: z.string().trim().min(1).max(20).optional(),
});

export const authRoutes = new Hono<AppEnv>();

/** POST /api/auth/code — send (or dev-echo) the verification code. */
authRoutes.post('/code', async (c) => {
  const body = requestCodeSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) {
    return c.json({ error: body.error.issues[0]?.message ?? '参数错误' }, 400);
  }
  if (config.devFixedCode) {
    // Dev shortcut: no real SMS in MVP (docs/02 §4.1, user decision).
    return c.json({
      devCode: config.devFixedCode,
      hint: '开发环境固定验证码，生产环境接入短信服务后移除',
    });
  }
  // TODO(M2+): integrate a real SMS provider here.
  return c.json({ error: '短信服务未配置' }, 503);
});

/** POST /api/auth/login — verify code, register-or-login, return JWT. */
authRoutes.post('/login', async (c) => {
  const body = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) {
    return c.json({ error: body.error.issues[0]?.message ?? '参数错误' }, 400);
  }
  const { phone, code, nickname } = body.data;

  if (config.devFixedCode) {
    if (code !== config.devFixedCode) {
      return c.json({ error: '验证码错误' }, 401);
    }
  } else {
    return c.json({ error: '短信服务未配置' }, 503);
  }

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.phone, phone))
    .limit(1);

  if (existing[0]) {
    const token = await issueToken(existing[0].id);
    return c.json({
      token,
      user: toUserDto(existing[0]),
      isNew: false,
    });
  }

  if (!nickname) {
    return c.json({ error: '新用户需要设置昵称', code: 'NICKNAME_REQUIRED' }, 400);
  }

  const [created] = await db
    .insert(users)
    .values({ id: newId(), phone, nickname, avatarUrl: null })
    .returning();
  const token = await issueToken(created.id);
  return c.json({ token, user: toUserDto(created), isNew: true });
});

/** GET /api/me — current user profile. */
authRoutes.get('/me', authMiddleware, async (c) => {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, c.get('userId')))
    .limit(1);
  if (!user) return c.json({ error: '用户不存在' }, 404);
  return c.json(toUserDto(user));
});

function toUserDto(row: typeof users.$inferSelect): User {
  return {
    id: row.id,
    phone: row.phone,
    nickname: row.nickname,
    avatarUrl: row.avatarUrl,
    createdAt: row.createdAt.toISOString(),
  };
}
