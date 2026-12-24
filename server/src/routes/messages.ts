import { Hono } from 'hono';
import { z } from 'zod';
import { and, asc, desc, eq, isNull, ne, or, sql } from 'drizzle-orm';
import { authMiddleware, type AppEnv } from '../auth.js';
import { db } from '../db/index.js';
import {
  circleMembers,
  circles,
  conversationPins,
  lastReads,
  messageLikes,
  messages,
  pinnedMessages,
  users,
} from '../db/schema.js';
import { newId, toMessageDto } from '../lib/utils.js';
import { broadcastToCircle, broadcastToDirect } from '../ws/broadcast.js';
import type {
  Conversation,
  ConversationKind,
  EntityRef,
  Message,
  User,
} from '@yueju/shared';

const sendMessageSchema = z.object({
  kind: z.enum(['circle', 'direct']),
  targetId: z.string().min(1),
  type: z.enum(['text', 'image']).default('text'),
  content: z.string().min(1).max(4000),
  refs: z.array(z.any()).max(10).default([]),
});

const editMessageSchema = z.object({
  content: z.string().min(1).max(4000),
});

const pinConversationSchema = z.object({ pinned: z.boolean() });
const pinMessageSchema = z.object({ pinned: z.boolean() });

export const messagesRoutes = new Hono<AppEnv>();

messagesRoutes.use('*', authMiddleware);

/**
 * GET /api/conversations — merged circle + direct conversation list
 * with last message, unread count and pin state (docs/02 §4.1).
 */
messagesRoutes.get('/conversations', async (c) => {
  const userId = c.get('userId');

  const [myCircles, pins, lastReadRows] = await Promise.all([
    db
      .select({
        circle: circles,
        memberCount: sql<number>`(
          select count(*)::int from ${circleMembers} cm where cm.circle_id = ${circles.id}
        )`.mapWith(Number),
      })
      .from(circleMembers)
      .innerJoin(circles, eq(circles.id, circleMembers.circleId))
      .where(eq(circleMembers.userId, userId)),
    db
      .select()
      .from(conversationPins)
      .where(eq(conversationPins.userId, userId)),
    db.select().from(lastReads).where(eq(lastReads.userId, userId)),
  ]);

  const readAt = (kind: ConversationKind, targetId: string): Date | null =>
    lastReadRows.find((row) => row.kind === kind && row.targetId === targetId)
      ?.readAt ?? null;

  const isPinned = (kind: ConversationKind, targetId: string): boolean =>
    pins.some((pin) => pin.kind === kind && pin.targetId === targetId);

  const conversations: Conversation[] = [];

  // Circle (group) conversations.
  for (const { circle, memberCount } of myCircles) {
    const watermark = readAt('circle', circle.id);
    const [lastRow] = await db
      .select()
      .from(messages)
      .where(eq(messages.circleId, circle.id))
      .orderBy(desc(messages.createdAt))
      .limit(1);
    const unread = await countUnread(messages.circleId, circle.id, userId, watermark);
    conversations.push({
      kind: 'circle',
      targetId: circle.id,
      title: circle.name,
      avatarUrl: null,
      lastMessage: lastRow
        ? toMessageDto(lastRow, await findUser(lastRow.senderId))
        : null,
      unreadCount: unread,
      isPinned: isPinned('circle', circle.id),
      memberCount,
    });
  }

  // Direct conversations: peers sharing at least one circle with me.
  const peerIds = await directPeerIds(userId);
  for (const peerId of peerIds) {
    const peer = await findUser(peerId);
    if (!peer) continue;
    const watermark = readAt('direct', peerId);
    const [lastRow] = await db
      .select()
      .from(messages)
      .where(
        and(
          isNull(messages.circleId),
          or(
            and(eq(messages.senderId, userId), eq(messages.receiverId, peerId)),
            and(eq(messages.senderId, peerId), eq(messages.receiverId, userId)),
          ),
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(1);
    const unread = await countUnread(
      messages.receiverId,
      peerId,
      userId,
      watermark,
      true,
    );
    conversations.push({
      kind: 'direct',
      targetId: peerId,
      title: peer.nickname,
      avatarUrl: peer.avatarUrl,
      lastMessage: lastRow
        ? toMessageDto(lastRow, await findUser(lastRow.senderId))
        : null,
      unreadCount: unread,
      isPinned: isPinned('direct', peerId),
      memberCount: 0,
    });
  }

  conversations.sort(
    (a, b) =>
      Number(b.isPinned) - Number(a.isPinned) ||
      (b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0) -
        (a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0),
  );
  return c.json(conversations);
});

/**
 * GET /api/messages — paged history, cursor = created_at of the oldest loaded message.
 * Query: kind=circle|direct, targetId, before (ISO), limit.
 */
messagesRoutes.get('/', async (c) => {
  const userId = c.get('userId');
  const kind: ConversationKind = c.req.query('kind') === 'direct' ? 'direct' : 'circle';
  const targetId = c.req.query('targetId');
  const before = c.req.query('before');
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 100);
  if (!targetId) return c.json({ error: '缺少会话标识' }, 400);

  const permission = await canAccessConversation(userId, kind, targetId);
  if (!permission) return c.json({ error: '无权限' }, 403);

  const where =
    kind === 'circle'
      ? and(
          eq(messages.circleId, targetId),
          before ? sql`${messages.createdAt} < ${new Date(before)}` : undefined,
        )
      : and(
          isNull(messages.circleId),
          or(
            and(eq(messages.senderId, userId), eq(messages.receiverId, targetId)),
            and(eq(messages.senderId, targetId), eq(messages.receiverId, userId)),
          ),
          before ? sql`${messages.createdAt} < ${new Date(before)}` : undefined,
        );

  const rows = await db
    .select()
    .from(messages)
    .where(where)
    .orderBy(desc(messages.createdAt))
    .limit(limit);

  const dto: Message[] = [];
  for (const row of rows) {
    dto.push(toMessageDto(row, await findUser(row.senderId)));
  }
  dto.reverse();
  return c.json(dto);
});

/**
 * POST /api/messages — send a message; broadcast to online members only.
 * No system push anywhere (docs/03 §6 low-interruption strategy).
 */
messagesRoutes.post('/', async (c) => {
  const userId = c.get('userId');
  const body = sendMessageSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) {
    return c.json({ error: body.error.issues[0]?.message ?? '参数错误' }, 400);
  }
  const { kind, targetId, type, content, refs } = body.data;

  const permission = await canAccessConversation(userId, kind, targetId);
  if (!permission) return c.json({ error: '你与该会话没有关系' }, 403);

  const [row] = await db
    .insert(messages)
    .values({
      id: newId(),
      senderId: userId,
      circleId: kind === 'circle' ? targetId : null,
      receiverId: kind === 'direct' ? targetId : null,
      type,
      content,
      refs: refs as EntityRef[],
    })
    .returning();

  // Own message must not count towards my unread.
  const now = new Date();
  await db
    .insert(lastReads)
    .values({ userId, kind, targetId, readAt: now })
    .onConflictDoUpdate({
      target: [lastReads.userId, lastReads.kind, lastReads.targetId],
      set: { readAt: now },
    });

  const dto = toMessageDto(row, await findUser(userId));
  const event = { type: 'message.new' as const, payload: dto };
  if (kind === 'circle') {
    await broadcastToCircle(targetId, event);
  } else {
    await broadcastToDirect(userId, targetId, event);
  }
  return c.json(dto, 201);
});

/** PUT /api/messages/:id — edit own un-recalled message; broadcast update. */
messagesRoutes.put('/:id', async (c) => {
  const userId = c.get('userId');
  const messageId = c.req.param('id');
  const body = editMessageSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: '消息内容不能为空' }, 400);

  const [message] = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!message) return c.json({ error: '消息不存在' }, 404);
  if (message.senderId !== userId) return c.json({ error: '只能编辑自己的消息' }, 403);
  if (message.deletedAt) return c.json({ error: '消息已撤回' }, 400);
  if (message.type !== 'text') return c.json({ error: '只有文本消息可编辑' }, 400);

  const [updated] = await db
    .update(messages)
    .set({ content: body.data.content, editedAt: new Date() })
    .where(eq(messages.id, messageId))
    .returning();
  const dto = toMessageDto(updated, await findUser(userId));
  await broadcastMessageUpdate(updated, dto);
  return c.json(dto);
});

/** DELETE /api/messages/:id — recall (撤销); placeholder rendered client-side. */
messagesRoutes.delete('/:id', async (c) => {
  const userId = c.get('userId');
  const messageId = c.req.param('id');

  const [message] = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!message) return c.json({ error: '消息不存在' }, 404);
  if (message.senderId !== userId) return c.json({ error: '只能撤回自己的消息' }, 403);
  if (message.deletedAt) return c.json({ error: '消息已撤回' }, 400);

  const [updated] = await db
    .update(messages)
    .set({ deletedAt: new Date() })
    .where(eq(messages.id, messageId))
    .returning();
  const dto = toMessageDto(updated, await findUser(userId));
  await broadcastMessageUpdate(updated, dto);
  return c.json(dto);
});

/**
 * POST /api/messages/:id/like — toggle a like on a group message.
 * Zero push by design (docs/02 §4.1); likes feed the quote pool for M3 reports.
 */
messagesRoutes.post('/:id/like', async (c) => {
  const userId = c.get('userId');
  const messageId = c.req.param('id');

  const [message] = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!message || message.deletedAt) return c.json({ error: '消息不存在' }, 404);
  if (!message.circleId) return c.json({ error: '单聊消息不支持点赞' }, 400);
  const [member] = await db
    .select()
    .from(circleMembers)
    .where(
      and(
        eq(circleMembers.circleId, message.circleId),
        eq(circleMembers.userId, userId),
      ),
    )
    .limit(1);
  if (!member) return c.json({ error: '无权限' }, 403);

  const [existing] = await db
    .select()
    .from(messageLikes)
    .where(
      and(eq(messageLikes.messageId, messageId), eq(messageLikes.userId, userId)),
    )
    .limit(1);

  if (existing) {
    await db
      .delete(messageLikes)
      .where(
        and(
          eq(messageLikes.messageId, messageId),
          eq(messageLikes.userId, userId),
        ),
      );
  } else {
    await db.insert(messageLikes).values({ messageId, userId });
  }

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int`.mapWith(Number) })
    .from(messageLikes)
    .where(eq(messageLikes.messageId, messageId));
  return c.json({ liked: !existing, likeCount: countRow?.count ?? 0 });
});

/** PUT /api/conversations/:kind/:targetId/read — mark a conversation read. */
messagesRoutes.put('/conversations/:kind/:targetId/read', async (c) => {
  const userId = c.get('userId');
  const kind: ConversationKind =
    c.req.param('kind') === 'direct' ? 'direct' : 'circle';
  const targetId = c.req.param('targetId');
  if (!(await canAccessConversation(userId, kind, targetId))) {
    return c.json({ error: '无权限' }, 403);
  }
  const now = new Date();
  await db
    .insert(lastReads)
    .values({ userId, kind, targetId, readAt: now })
    .onConflictDoUpdate({
      target: [lastReads.userId, lastReads.kind, lastReads.targetId],
      set: { readAt: now },
    });
  return c.json({ ok: true });
});

/** PUT /api/conversations/:kind/:targetId/pin — toggle conversation pin. */
messagesRoutes.put('/conversations/:kind/:targetId/pin', async (c) => {
  const userId = c.get('userId');
  const kind: ConversationKind =
    c.req.param('kind') === 'direct' ? 'direct' : 'circle';
  const targetId = c.req.param('targetId');
  const body = pinConversationSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: '参数错误' }, 400);

  if (body.data.pinned) {
    await db
      .insert(conversationPins)
      .values({ userId, kind, targetId })
      .onConflictDoNothing();
  } else {
    await db
      .delete(conversationPins)
      .where(
        and(
          eq(conversationPins.userId, userId),
          eq(conversationPins.kind, kind),
          eq(conversationPins.targetId, targetId),
        ),
      );
  }
  return c.json({ pinned: body.data.pinned });
});

/** PUT /api/circles/:id/pinned/:messageId — pin/unpin a message inside a circle. */
messagesRoutes.put('/circles/:id/pinned/:messageId', async (c) => {
  const userId = c.get('userId');
  const circleId = c.req.param('id');
  const messageId = c.req.param('messageId');
  const body = pinMessageSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: '参数错误' }, 400);

  const [member] = await db
    .select()
    .from(circleMembers)
    .where(
      and(eq(circleMembers.circleId, circleId), eq(circleMembers.userId, userId)),
    )
    .limit(1);
  if (!member) return c.json({ error: '无权限' }, 403);

  const [message] = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!message || message.circleId !== circleId || message.deletedAt) {
    return c.json({ error: '消息不存在' }, 404);
  }

  if (body.data.pinned) {
    await db
      .insert(pinnedMessages)
      .values({ circleId, messageId, pinnedBy: userId })
      .onConflictDoNothing();
  } else {
    await db
      .delete(pinnedMessages)
      .where(
        and(
          eq(pinnedMessages.circleId, circleId),
          eq(pinnedMessages.messageId, messageId),
        ),
      );
  }
  return c.json({ pinned: body.data.pinned });
});

// ---- helpers ----

/** Circle chats: I am a member. Direct chats: we share at least one circle. */
async function canAccessConversation(
  userId: string,
  kind: ConversationKind,
  targetId: string,
): Promise<boolean> {
  if (kind === 'circle') {
    const [row] = await db
      .select()
      .from(circleMembers)
      .where(
        and(eq(circleMembers.circleId, targetId), eq(circleMembers.userId, userId)),
      )
      .limit(1);
    return Boolean(row);
  }
  const me = await db
    .select({ circleId: circleMembers.circleId })
    .from(circleMembers)
    .where(eq(circleMembers.userId, userId));
  const peer = await db
    .select({ circleId: circleMembers.circleId })
    .from(circleMembers)
    .where(eq(circleMembers.userId, targetId));
  const mine = new Set(me.map((row) => row.circleId));
  return peer.some((row) => mine.has(row.circleId));
}

/** Peers who exchanged direct messages with me and still share a circle. */
async function directPeerIds(userId: string): Promise<string[]> {
  const sent = await db
    .select({ peerId: messages.receiverId })
    .from(messages)
    .where(
      and(
        eq(messages.senderId, userId),
        isNull(messages.circleId),
        isNull(messages.deletedAt),
      ),
    );
  const received = await db
    .select({ peerId: messages.senderId })
    .from(messages)
    .where(
      and(
        eq(messages.receiverId, userId),
        isNull(messages.circleId),
        isNull(messages.deletedAt),
      ),
    );
  const peerIds = new Set<string>();
  for (const row of [...sent, ...received]) {
    if (row.peerId && row.peerId !== userId) peerIds.add(row.peerId);
  }
  return [...peerIds];
}

/** Unread = messages sent by others after the read watermark. */
async function countUnread(
  targetColumn:
    | typeof messages.circleId
    | typeof messages.receiverId,
  targetId: string,
  userId: string,
  watermark: Date | null,
  directOnly = false,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int`.mapWith(Number) })
    .from(messages)
    .where(
      and(
        ne(messages.senderId, userId),
        eq(targetColumn, targetId),
        directOnly ? isNull(messages.circleId) : undefined,
        watermark ? sql`${messages.createdAt} > ${watermark}` : undefined,
      ),
    );
  return row?.count ?? 0;
}

async function findUser(userId: string): Promise<User | null> {
  if (userId === 'agent') return null;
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

/** Broadcast an update for the conversation the message belongs to. */
async function broadcastMessageUpdate(
  row: typeof messages.$inferSelect,
  dto: Message,
): Promise<void> {
  const event = { type: 'message.updated' as const, payload: dto };
  if (row.circleId) {
    await broadcastToCircle(row.circleId, event);
  } else if (row.receiverId) {
    await broadcastToDirect(row.senderId, row.receiverId, event);
  }
}
