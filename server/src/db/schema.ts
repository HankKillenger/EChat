import {
  boolean,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

/**
 * Database schema for M1 (docs/04 §4).
 * M2 adds events / responses / expenses / notices / share sessions.
 * Foreign keys are intentionally loose for MVP velocity; integrity is
 * enforced at the application layer.
 */

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  phone: text('phone').notNull().unique(),
  nickname: text('nickname').notNull(),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const circles = pgTable('circles', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** 6-char trust token; reset invalidates the old code immediately. */
  inviteCode: text('invite_code').notNull().unique(),
  ownerId: text('owner_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** The only relationship primitive: circle membership (docs/02 §4.1). */
export const circleMembers = pgTable(
  'circle_members',
  {
    circleId: text('circle_id').notNull(),
    userId: text('user_id').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** "Friends" = starred circle members. */
    isStarred: boolean('is_starred').notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.circleId, table.userId] }),
    index('circle_members_user_idx').on(table.userId),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    /** UUID, or the reserved AGENT_USER_ID ('agent') for agent messages. */
    senderId: text('sender_id').notNull(),
    circleId: text('circle_id'),
    receiverId: text('receiver_id'),
    type: text('type').notNull().default('text'),
    content: text('content').notNull(),
    /** Structured entity references: @user / @event / @photo (docs/04 §3). */
    refs: jsonb('refs').notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('messages_circle_idx').on(table.circleId, table.createdAt),
    index('messages_direct_idx').on(table.receiverId, table.createdAt),
  ],
);

export const messageLikes = pgTable(
  'message_likes',
  {
    messageId: text('message_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.userId] }),
    index('message_likes_user_idx').on(table.userId),
  ],
);

export const announcements = pgTable('announcements', {
  id: text('id').primaryKey(),
  circleId: text('circle_id').notNull(),
  authorId: text('author_id').notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const pinnedMessages = pgTable(
  'pinned_messages',
  {
    circleId: text('circle_id').notNull(),
    messageId: text('message_id').notNull(),
    pinnedBy: text('pinned_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.circleId, table.messageId] })],
);

/** Per-user conversation pins (会话置顶, survives restarts). */
export const conversationPins = pgTable(
  'conversation_pins',
  {
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(), // 'circle' | 'direct'
    targetId: text('target_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.kind, table.targetId] }),
  ],
);

/** Per-user read watermark per conversation; unread = messages after it. */
export const lastReads = pgTable(
  'last_reads',
  {
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(),
    targetId: text('target_id').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.kind, table.targetId] }),
  ],
);

export const photos = pgTable(
  'photos',
  {
    id: text('id').primaryKey(),
    circleId: text('circle_id').notNull(),
    eventId: text('event_id'),
    uploaderId: text('uploader_id').notNull(),
    /** 'album' in M1; event albums arrive in M2. */
    source: text('source').notNull().default('album'),
    /** 'all' in M1; 'participants' arrives with event albums in M2. */
    visibility: text('visibility').notNull().default('all'),
    /** Relative path under UPLOAD_DIR. */
    storageKey: text('storage_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('photos_circle_idx').on(table.circleId, table.createdAt)],
);

export const comments = pgTable(
  'comments',
  {
    id: text('id').primaryKey(),
    photoId: text('photo_id').notNull(),
    authorId: text('author_id').notNull(),
    content: text('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('comments_photo_idx').on(table.photoId, table.createdAt)],
);

export const commentLikes = pgTable(
  'comment_likes',
  {
    commentId: text('comment_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.commentId, table.userId] }),
    index('comment_likes_user_idx').on(table.userId),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type CircleRow = typeof circles.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type PhotoRow = typeof photos.$inferSelect;
export type CommentRow = typeof comments.$inferSelect;
