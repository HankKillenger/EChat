import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';
import { authMiddleware, type AppEnv } from '../auth.js';
import { db } from '../db/index.js';
import {
  announcements,
  circleMembers,
  circles,
  messages,
  pinnedMessages,
  users,
} from '../db/schema.js';
import { generateInviteCode, newId, toMessageDto } from '../lib/utils.js';
import { agentService } from '../services/agent.js';
import { broadcastToCircle } from '../ws/broadcast.js';
import type {
  Announcement,
  Circle,
  CircleMember,
  CircleOverview,
  PinnedMessage,
} from '@yueju/shared';

const createCircleSchema = z.object({
  name: z.string().trim().min(1).max(30),
});

const joinCircleSchema = z.object({
  inviteCode: z.string().trim().toUpperCase().length(6),
});

const starSchema = z.object({ starred: z.boolean() });
const announcementSchema = z.object({ content: z.string().trim().min(1).max(500) });

export const circlesRoutes = new Hono<AppEnv>();

circlesRoutes.use('*', authMiddleware);

/** POST /api/circles — create a circle; owner joins automatically. */
circlesRoutes.post('/', async (c) => {
  const body = createCircleSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: '圈子名称不能为空' }, 400);

  const userId = c.get('userId');
  const circleId = newId();
  const inviteCode = await uniqueInviteCode();

  await db.insert(circles).values({
    id: circleId,
    name: body.data.name,
    inviteCode,
    ownerId: userId,
  });
  await db.insert(circleMembers).values({ circleId, userId });

  return c.json(
    toCircleDto({
      id: circleId,
      name: body.data.name,
      inviteCode,
      ownerId: userId,
      createdAt: new Date(),
    }),
    201,
  );
});

/** GET /api/circles — circles I belong to. */
circlesRoutes.get('/', async (c) => {
  const userId = c.get('userId');
  const rows = await db
    .select({
      circle: circles,
      memberCount: sql<number>`(
        select count(*)::int from ${circleMembers} cm where cm.circle_id = ${circles.id}
      )`.mapWith(Number),
    })
    .from(circleMembers)
    .innerJoin(circles, eq(circles.id, circleMembers.circleId))
    .where(eq(circleMembers.userId, userId));

  const result: CircleOverview[] = rows.map(({ circle, memberCount }) => ({
    ...toCircleDto(circle),
    memberCount,
  }));
  return c.json(result);
});

/** POST /api/circles/join — enter a circle with its 6-char invite code. */
circlesRoutes.post('/join', async (c) => {
  const body = joinCircleSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: '邀请码格式不正确' }, 400);

  const [circle] = await db
    .select()
    .from(circles)
    .where(eq(circles.inviteCode, body.data.inviteCode))
    .limit(1);
  if (!circle) return c.json({ error: '邀请码无效，请检查后重试' }, 404);

  const userId = c.get('userId');
  const [existing] = await db
    .select()
    .from(circleMembers)
    .where(
      and(
        eq(circleMembers.circleId, circle.id),
        eq(circleMembers.userId, userId),
      ),
    )
    .limit(1);

  if (!existing) {
    await db.insert(circleMembers).values({ circleId: circle.id, userId });
    const [me] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    // Agent welcome message (rule engine, no push).
    await agentService
      .welcomeToCircle(circle.id, circle.name, me?.nickname ?? '新朋友')
      .catch((error) => console.error('[agent] welcome failed:', error));
  }
  return c.json(toCircleDto(circle));
});

/** GET /api/circles/:id — circle detail: announcement + pinned messages. */
circlesRoutes.get('/:id', async (c) => {
  const userId = c.get('userId');
  const circleId = c.req.param('id');
  if (!(await isMember(userId, circleId))) {
    return c.json({ error: '无权限查看该圈子' }, 403);
  }

  const [circle] = await db
    .select()
    .from(circles)
    .where(eq(circles.id, circleId))
    .limit(1);
  if (!circle) return c.json({ error: '圈子不存在' }, 404);

  const [announcement] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.circleId, circleId))
    .orderBy(desc(announcements.createdAt))
    .limit(1);

  const pinnedRows = await db
    .select()
    .from(pinnedMessages)
    .where(eq(pinnedMessages.circleId, circleId));

  const pinned: PinnedMessage[] = [];
  for (const pin of pinnedRows) {
    const [message] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, pin.messageId))
      .limit(1);
    if (!message || message.deletedAt) continue;
    const sender = await findUser(message.senderId);
    pinned.push({
      circleId: pin.circleId,
      messageId: pin.messageId,
      pinnedBy: pin.pinnedBy,
      createdAt: pin.createdAt.toISOString(),
      message: toMessageDto(message, sender),
    });
  }

  const announcementDto: Announcement | null = announcement
    ? {
        id: announcement.id,
        circleId: announcement.circleId,
        authorId: announcement.authorId,
        author: await findUser(announcement.authorId),
        content: announcement.content,
        createdAt: announcement.createdAt.toISOString(),
      }
    : null;

  return c.json({ circle: toCircleDto(circle), announcement: announcementDto, pinned });
});

/** GET /api/circles/:id/members — member list with star state. */
circlesRoutes.get('/:id/members', async (c) => {
  const userId = c.get('userId');
  const circleId = c.req.param('id');
  if (!(await isMember(userId, circleId))) {
    return c.json({ error: '无权限查看该圈子' }, 403);
  }
  const rows = await db
    .select()
    .from(circleMembers)
    .innerJoin(users, eq(users.id, circleMembers.userId))
    .where(eq(circleMembers.circleId, circleId))
    .orderBy(circleMembers.joinedAt);

  const result: CircleMember[] = rows.map(({ circle_members, users }) => ({
    circleId: circle_members.circleId,
    userId: circle_members.userId,
    joinedAt: circle_members.joinedAt.toISOString(),
    isStarred: circle_members.isStarred,
    user: {
      id: users.id,
      phone: users.phone,
      nickname: users.nickname,
      avatarUrl: users.avatarUrl,
      createdAt: users.createdAt.toISOString(),
    },
  }));
  return c.json(result);
});

/** PUT /api/circles/:id/members/:userId/star — mark/unmark a friend star. */
circlesRoutes.put('/:id/members/:userId/star', async (c) => {
  const me = c.get('userId');
  const circleId = c.req.param('id');
  const targetUserId = c.req.param('userId');
  if (!(await isMember(me, circleId))) {
    return c.json({ error: '无权限' }, 403);
  }
  const body = starSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: '参数错误' }, 400);

  const [updated] = await db
    .update(circleMembers)
    .set({ isStarred: body.data.starred })
    .where(
      and(
        eq(circleMembers.circleId, circleId),
        eq(circleMembers.userId, targetUserId),
      ),
    )
    .returning();
  if (!updated) return c.json({ error: '该成员不存在' }, 404);
  return c.json({ starred: updated.isStarred });
});

/** POST /api/circles/:id/invite-code/reset — owner-only; old code dies instantly. */
circlesRoutes.post('/:id/invite-code/reset', async (c) => {
  const userId = c.get('userId');
  const circleId = c.req.param('id');
  const [circle] = await db
    .select()
    .from(circles)
    .where(eq(circles.id, circleId))
    .limit(1);
  if (!circle) return c.json({ error: '圈子不存在' }, 404);
  if (circle.ownerId !== userId) {
    return c.json({ error: '只有圈主可以重置邀请码' }, 403);
  }
  const inviteCode = await uniqueInviteCode();
  await db.update(circles).set({ inviteCode }).where(eq(circles.id, circleId));
  return c.json({ inviteCode });
});

/** PUT /api/circles/:id/announcement — owner-only; broadcast to online members. */
circlesRoutes.put('/:id/announcement', async (c) => {
  const userId = c.get('userId');
  const circleId = c.req.param('id');
  const [circle] = await db
    .select()
    .from(circles)
    .where(eq(circles.id, circleId))
    .limit(1);
  if (!circle) return c.json({ error: '圈子不存在' }, 404);
  if (circle.ownerId !== userId) {
    return c.json({ error: '只有圈主可以修改公告' }, 403);
  }
  const body = announcementSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: '公告内容不能为空' }, 400);

  const [row] = await db
    .insert(announcements)
    .values({
      id: newId(),
      circleId,
      authorId: userId,
      content: body.data.content,
    })
    .returning();

  const announcement: Announcement = {
    id: row.id,
    circleId: row.circleId,
    authorId: row.authorId,
    author: await findUser(row.authorId),
    content: row.content,
    createdAt: row.createdAt.toISOString(),
  };
  await broadcastToCircle(circleId, { type: 'announcement.new', payload: announcement });
  return c.json(announcement);
});

// ---- helpers ----

async function isMember(userId: string, circleId: string): Promise<boolean> {
  const [row] = await db
    .select()
    .from(circleMembers)
    .where(
      and(eq(circleMembers.circleId, circleId), eq(circleMembers.userId, userId)),
    )
    .limit(1);
  return Boolean(row);
}

async function findUser(userId: string) {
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

function toCircleDto(row: typeof circles.$inferSelect): Circle {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.inviteCode,
    ownerId: row.ownerId,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Invite codes are unique in DB; retry on the rare collision. */
async function uniqueInviteCode(): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateInviteCode();
    const [existing] = await db
      .select({ id: circles.id })
      .from(circles)
      .where(eq(circles.inviteCode, code))
      .limit(1);
    if (!existing) return code;
  }
  throw new Error('failed to generate a unique invite code');
}
