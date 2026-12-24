import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { authMiddleware, type AppEnv } from '../auth.js';
import { config, photoUrl } from '../config.js';
import { db } from '../db/index.js';
import {
  circleMembers,
  commentLikes,
  comments,
  photos,
  users,
} from '../db/schema.js';
import { newId } from '../lib/utils.js';
import { broadcastToCircle } from '../ws/broadcast.js';
import type { Comment, Photo, User } from '@yueju/shared';

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const commentSchema = z.object({ content: z.string().trim().min(1).max(500) });

export const photosRoutes = new Hono<AppEnv>();

photosRoutes.use('*', authMiddleware);

/**
 * POST /api/photos/upload — multipart (circleId + file).
 * Photos live on the server local volume (docs/04 §7); circle members only.
 */
photosRoutes.post('/upload', async (c) => {
  const userId = c.get('userId');
  const body = await c.req.parseBody().catch(() => null);
  if (!body) return c.json({ error: '上传格式错误' }, 400);

  const circleId = typeof body.circleId === 'string' ? body.circleId : '';
  const file = body.file;
  if (!circleId || !(file instanceof File)) {
    return c.json({ error: '缺少圈子或图片' }, 400);
  }

  const [member] = await db
    .select()
    .from(circleMembers)
    .where(
      and(eq(circleMembers.circleId, circleId), eq(circleMembers.userId, userId)),
    )
    .limit(1);
  if (!member) return c.json({ error: '无权限' }, 403);

  const ext = ALLOWED_MIME[file.type];
  if (!ext) return c.json({ error: '仅支持 JPG/PNG/WebP/GIF 图片' }, 400);
  if (file.size > MAX_PHOTO_BYTES) return c.json({ error: '图片不能超过 10MB' }, 400);

  const photoId = newId();
  const storageKey = `${circleId}/${photoId}${ext}`;
  const absolutePath = path.join(config.uploadDir, storageKey);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, Buffer.from(await file.arrayBuffer()));

  const [row] = await db
    .insert(photos)
    .values({
      id: photoId,
      circleId,
      eventId: null,
      uploaderId: userId,
      source: 'album',
      visibility: 'all',
      storageKey,
    })
    .returning();

  const dto: Photo = {
    id: row.id,
    circleId: row.circleId,
    eventId: row.eventId,
    uploaderId: row.uploaderId,
    uploader: await findUser(row.uploaderId),
    source: 'album',
    visibility: 'all',
    url: photoUrl(row.storageKey),
    createdAt: row.createdAt.toISOString(),
    commentCount: 0,
  };

  // Real-time refresh for online members only; no badge/red-dot anywhere.
  await broadcastToCircle(circleId, { type: 'photo.new', payload: dto });
  return c.json(dto, 201);
});

/** GET /api/circles/:id/photos — circle album, newest first (members only). */
photosRoutes.get('/circles/:id/photos', async (c) => {
  const userId = c.get('userId');
  const circleId = c.req.param('id');
  const [member] = await db
    .select()
    .from(circleMembers)
    .where(
      and(eq(circleMembers.circleId, circleId), eq(circleMembers.userId, userId)),
    )
    .limit(1);
  if (!member) return c.json({ error: '无权限查看该相册' }, 403);

  const rows = await db
    .select({
      photo: photos,
      commentCount: sql<number>`(
        select count(*)::int from ${comments} cm where cm.photo_id = ${photos.id}
      )`.mapWith(Number),
    })
    .from(photos)
    .where(eq(photos.circleId, circleId))
    .orderBy(desc(photos.createdAt))
    .limit(200);

  const result: Photo[] = [];
  for (const { photo, commentCount } of rows) {
    result.push({
      id: photo.id,
      circleId: photo.circleId,
      eventId: photo.eventId,
      uploaderId: photo.uploaderId,
      uploader: await findUser(photo.uploaderId),
      source: photo.source as Photo['source'],
      visibility: photo.visibility as Photo['visibility'],
      url: photoUrl(photo.storageKey),
      createdAt: photo.createdAt.toISOString(),
      commentCount,
    });
  }
  return c.json(result);
});

/** GET /api/photos/:id — single photo (members only). */
photosRoutes.get('/:id', async (c) => {
  const userId = c.get('userId');
  const [photo] = await db.select().from(photos).where(eq(photos.id, c.req.param('id'))).limit(1);
  if (!photo) return c.json({ error: '照片不存在' }, 404);
  const [member] = await db
    .select()
    .from(circleMembers)
    .where(
      and(eq(circleMembers.circleId, photo.circleId), eq(circleMembers.userId, userId)),
    )
    .limit(1);
  if (!member) return c.json({ error: '无权限' }, 403);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int`.mapWith(Number) })
    .from(comments)
    .where(eq(comments.photoId, photo.id));
  return c.json({
    id: photo.id,
    circleId: photo.circleId,
    eventId: photo.eventId,
    uploaderId: photo.uploaderId,
    uploader: await findUser(photo.uploaderId),
    source: photo.source as Photo['source'],
    visibility: photo.visibility as Photo['visibility'],
    url: photoUrl(photo.storageKey),
    createdAt: photo.createdAt.toISOString(),
    commentCount: countRow?.count ?? 0,
  } satisfies Photo);
});

/** GET /api/photos/:id/comments — comments inherit the photo's visibility. */
photosRoutes.get('/:id/comments', async (c) => {
  const userId = c.get('userId');
  const photoId = c.req.param('id');
  const [photo] = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .limit(1);
  if (!photo) return c.json({ error: '照片不存在' }, 404);
  const [member] = await db
    .select()
    .from(circleMembers)
    .where(
      and(eq(circleMembers.circleId, photo.circleId), eq(circleMembers.userId, userId)),
    )
    .limit(1);
  if (!member) return c.json({ error: '无权限' }, 403);

  const rows = await db
    .select()
    .from(comments)
    .where(eq(comments.photoId, photoId))
    .orderBy(comments.createdAt);

  const myLikes = new Set(
    (
      await db
        .select({ commentId: commentLikes.commentId })
        .from(commentLikes)
        .where(eq(commentLikes.userId, userId))
    ).map((row) => row.commentId),
  );

  const result: Comment[] = [];
  for (const row of rows) {
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int`.mapWith(Number) })
      .from(commentLikes)
      .where(eq(commentLikes.commentId, row.id));
    result.push({
      id: row.id,
      photoId: row.photoId,
      authorId: row.authorId,
      author: await findUser(row.authorId),
      content: row.content,
      createdAt: row.createdAt.toISOString(),
      likeCount: countRow?.count ?? 0,
      likedByMe: myLikes.has(row.id),
    });
  }
  return c.json(result);
});

/**
 * POST /api/photos/:id/comments — comment on a photo.
 * Zero push by design (docs/02 §4.1); @-mentions gain importance in M3.
 */
photosRoutes.post('/:id/comments', async (c) => {
  const userId = c.get('userId');
  const photoId = c.req.param('id');
  const body = commentSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: '评论内容不能为空' }, 400);

  const [photo] = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .limit(1);
  if (!photo) return c.json({ error: '照片不存在' }, 404);
  const [member] = await db
    .select()
    .from(circleMembers)
    .where(
      and(eq(circleMembers.circleId, photo.circleId), eq(circleMembers.userId, userId)),
    )
    .limit(1);
  if (!member) return c.json({ error: '无权限' }, 403);

  const [row] = await db
    .insert(comments)
    .values({ id: newId(), photoId, authorId: userId, content: body.data.content })
    .returning();

  const dto: Comment = {
    id: row.id,
    photoId: row.photoId,
    authorId: row.authorId,
    author: await findUser(row.authorId),
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    likeCount: 0,
    likedByMe: false,
  };

  // Real-time refresh for online viewers only; no badge/red-dot anywhere.
  await broadcastToCircle(photo.circleId, { type: 'comment.new', payload: dto });
  return c.json(dto, 201);
});

/**
 * POST /api/comments/:id/like — toggle a like on a comment.
 * Zero push; likes feed the quote pool for weekly reports (docs/02 §4.2).
 */
photosRoutes.post('/comments/:id/like', async (c) => {
  const userId = c.get('userId');
  const commentId = c.req.param('id');

  const [comment] = await db
    .select()
    .from(comments)
    .where(eq(comments.id, commentId))
    .limit(1);
  if (!comment) return c.json({ error: '评论不存在' }, 404);
  const [photo] = await db
    .select()
    .from(photos)
    .where(eq(photos.id, comment.photoId))
    .limit(1);
  if (!photo) return c.json({ error: '照片不存在' }, 404);
  const [member] = await db
    .select()
    .from(circleMembers)
    .where(
      and(eq(circleMembers.circleId, photo.circleId), eq(circleMembers.userId, userId)),
    )
    .limit(1);
  if (!member) return c.json({ error: '无权限' }, 403);

  const [existing] = await db
    .select()
    .from(commentLikes)
    .where(
      and(eq(commentLikes.commentId, commentId), eq(commentLikes.userId, userId)),
    )
    .limit(1);

  if (existing) {
    await db
      .delete(commentLikes)
      .where(
        and(
          eq(commentLikes.commentId, commentId),
          eq(commentLikes.userId, userId),
        ),
      );
  } else {
    await db.insert(commentLikes).values({ commentId, userId });
  }

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int`.mapWith(Number) })
    .from(commentLikes)
    .where(eq(commentLikes.commentId, commentId));
  return c.json({ liked: !existing, likeCount: countRow?.count ?? 0 });
});

// ---- helpers ----

async function findUser(userId: string): Promise<User | null> {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user
    ? {
        id: user.id,
        phone: user.phone,
        nickname: user.nickname,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt.toISOString(),
      }
    : null;
}
