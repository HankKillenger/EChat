import { Hono } from 'hono';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { authMiddleware, type AppEnv } from '../auth.js';
import { config } from '../config.js';
import { newId } from '../lib/utils.js';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

/**
 * POST /api/uploads — generic image upload for chat messages.
 * Stored under uploads/chat/ on the server local volume (docs/04 §7).
 */
export const uploadsRoutes = new Hono<AppEnv>();

uploadsRoutes.use('*', authMiddleware);

uploadsRoutes.post('/', async (c) => {
  const body = await c.req.parseBody().catch(() => null);
  const file = body?.file;
  if (!(file instanceof File)) return c.json({ error: '缺少图片文件' }, 400);

  const ext = ALLOWED_MIME[file.type];
  if (!ext) return c.json({ error: '仅支持 JPG/PNG/WebP/GIF 图片' }, 400);
  if (file.size > MAX_IMAGE_BYTES) return c.json({ error: '图片不能超过 10MB' }, 400);

  const storageKey = `chat/${newId()}${ext}`;
  const absolutePath = path.join(config.uploadDir, storageKey);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, Buffer.from(await file.arrayBuffer()));

  return c.json({ url: `/uploads/${storageKey}` }, 201);
});
