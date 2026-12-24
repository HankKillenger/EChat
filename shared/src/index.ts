/**
 * @yueju/shared
 * Shared type contracts between the Expo client and the Hono server.
 * Mirrors the data model defined in docs/04-技术可行性.md §4 (M1 scope).
 */

// ============ Common ============

export interface ApiError {
  error: string;
}

// ============ User ============

export interface User {
  id: string;
  phone: string;
  nickname: string;
  avatarUrl: string | null;
  createdAt: string; // ISO 8601
}

// ============ Circle ============

export interface Circle {
  id: string;
  name: string;
  inviteCode: string; // 6-char trust token; resetting invalidates the old code
  ownerId: string;
  createdAt: string;
}

export interface CircleOverview extends Circle {
  memberCount: number;
}

/** Circle membership; "friends" = starred circle members (docs/02 §4.1). */
export interface CircleMember {
  circleId: string;
  userId: string;
  joinedAt: string;
  isStarred: boolean;
  user: User;
}

// ============ Messages ============

export type MessageType = 'text' | 'image' | 'system' | 'agent';

/** Structured reference pointer (@person / @event / @photo), docs/04 §3. */
export type EntityRefType = 'user' | 'event' | 'photo';

export interface EntityRef {
  type: EntityRefType;
  id: string;
  label: string; // render fallback when the target becomes invisible
}

export interface Message {
  id: string;
  senderId: string; // agent messages use a reserved system user id
  sender: User | null;
  /** Group chat message when non-null; direct message when null. */
  circleId: string | null;
  /** Direct-message recipient when circleId is null. */
  receiverId: string | null;
  type: MessageType;
  /** Text body, or relative URL for images. */
  content: string;
  refs: EntityRef[];
  createdAt: string;
  editedAt: string | null;
  /** Set on recall (撤销); render as placeholder. */
  deletedAt: string | null;
}

export interface MessageLike {
  messageId: string;
  userId: string;
  createdAt: string;
}

// ============ Announcements & Pins ============

export interface Announcement {
  id: string;
  circleId: string;
  authorId: string;
  author: User | null;
  content: string;
  createdAt: string;
}

/** Message pinned inside a group chat (shown on the circle home page). */
export interface PinnedMessage {
  circleId: string;
  messageId: string;
  pinnedBy: string;
  createdAt: string;
  message: Message;
}

/** Per-user conversation pin (会话置顶, persisted across restarts). */
export type ConversationKind = 'circle' | 'direct';

export interface ConversationPin {
  userId: string;
  kind: ConversationKind;
  /** circleId for kind=circle; the peer userId for kind=direct. */
  targetId: string;
  createdAt: string;
}

// ============ Photos & Comments ============

/** M1 only creates album photos; event albums arrive in M2. */
export type PhotoSource = 'album' | 'event';
export type PhotoVisibility = 'all' | 'participants';

export interface Photo {
  id: string;
  circleId: string;
  eventId: string | null;
  uploaderId: string;
  uploader: User | null;
  source: PhotoSource;
  visibility: PhotoVisibility;
  url: string;
  createdAt: string;
  commentCount: number;
}

export interface Comment {
  id: string;
  photoId: string;
  authorId: string;
  author: User | null;
  content: string;
  createdAt: string;
  likeCount: number;
  likedByMe: boolean;
}

export interface CommentLike {
  commentId: string;
  userId: string;
}

// ============ Conversations (client list) ============

export interface Conversation {
  kind: ConversationKind;
  /** circleId for circle chats; the peer userId for direct chats. */
  targetId: string;
  title: string;
  avatarUrl: string | null;
  lastMessage: Message | null;
  unreadCount: number;
  isPinned: boolean;
  memberCount: number; // circle chats only, 0 for direct
}

// ============ Auth ============

export interface LoginRequest {
  phone: string;
  code: string;
  /** Required when registering a new account. */
  nickname?: string;
}

export interface LoginResponse {
  token: string;
  user: User;
  isNew: boolean;
}

// ============ WebSocket protocol ============
// Self-built long connection (docs/04 §3): token auth, message events,
// heartbeat, and pull-based compensation on reconnect.

export interface ServerEventMessageNew {
  type: 'message.new';
  payload: Message;
}

export interface ServerEventMessageUpdated {
  type: 'message.updated';
  payload: Message;
}

export interface ServerEventAnnouncement {
  type: 'announcement.new';
  payload: Announcement;
}

export interface ServerEventPhoto {
  type: 'photo.new';
  payload: Photo;
}

export interface ServerEventComment {
  type: 'comment.new';
  payload: Comment;
}

export interface ServerEventPong {
  type: 'pong';
  payload: { ts: number };
}

export type ServerEvent =
  | ServerEventMessageNew
  | ServerEventMessageUpdated
  | ServerEventAnnouncement
  | ServerEventPhoto
  | ServerEventComment
  | ServerEventPong;

export type ClientEvent =
  | { type: 'ping'; payload: { ts: number } }
  | { type: 'message.ack'; payload: { messageId: string } }
  | {
      type: 'conversation.read';
      payload: { kind: ConversationKind; targetId: string };
    };

// ============ Constants ============

/** Reserved user id for agent/system messages. */
export const AGENT_USER_ID = 'agent';

/** 6-char invite code pattern (clipboard recognition on first launch). */
export const INVITE_CODE_PATTERN = /(?:^|[^0-9A-Z])([0-9A-Z]{6})(?:$|[^0-9A-Z])/;
