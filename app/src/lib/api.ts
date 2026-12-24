import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from './config';
import type {
  Announcement,
  Circle,
  CircleMember,
  CircleOverview,
  Comment,
  Conversation,
  ConversationKind,
  EntityRef,
  LoginResponse,
  Message,
  Photo,
  PinnedMessage,
  User,
} from '@yueju/shared';

/** Raised when the server responds with a non-2xx status. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const TOKEN_KEY = 'yueju.token';

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    formData?: FormData;
    auth?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.auth !== false) {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body:
      options.formData ??
      (options.body !== undefined ? JSON.stringify(options.body) : undefined),
  });

  const data = (await response.json().catch(() => null)) as
    | Record<string, unknown>
    | null;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      String(data?.error ?? `请求失败 (${response.status})`),
      typeof data?.code === 'string' ? data.code : undefined,
    );
  }
  return data as T;
}

// ---- auth ----

export const api = {
  requestCode: (phone: string) =>
    request<{ devCode?: string; hint?: string }>('/api/auth/code', {
      method: 'POST',
      body: { phone },
      auth: false,
    }),

  login: (phone: string, code: string, nickname?: string) =>
    request<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: { phone, code, nickname },
      auth: false,
    }),

  me: () => request<User>('/api/me'),

  // ---- circles ----

  listCircles: () => request<CircleOverview[]>('/api/circles'),
  createCircle: (name: string) =>
    request<Circle>('/api/circles', { method: 'POST', body: { name } }),
  joinCircle: (inviteCode: string) =>
    request<Circle>('/api/circles/join', {
      method: 'POST',
      body: { inviteCode },
    }),
  getCircle: (circleId: string) =>
    request<{
      circle: Circle;
      announcement: Announcement | null;
      pinned: PinnedMessage[];
    }>(`/api/circles/${circleId}`),
  circleMembers: (circleId: string) =>
    request<CircleMember[]>(`/api/circles/${circleId}/members`),
  starMember: (circleId: string, userId: string, starred: boolean) =>
    request<{ starred: boolean }>(
      `/api/circles/${circleId}/members/${userId}/star`,
      { method: 'PUT', body: { starred } },
    ),
  resetInviteCode: (circleId: string) =>
    request<{ inviteCode: string }>(
      `/api/circles/${circleId}/invite-code/reset`,
      { method: 'POST' },
    ),
  setAnnouncement: (circleId: string, content: string) =>
    request<Announcement>(`/api/circles/${circleId}/announcement`, {
      method: 'PUT',
      body: { content },
    }),

  // ---- conversations & messages ----

  conversations: () => request<Conversation[]>('/api/messages/conversations'),
  messages: (kind: ConversationKind, targetId: string, before?: string) => {
    const query = new URLSearchParams({ kind, targetId });
    if (before) query.set('before', before);
    return request<Message[]>(`/api/messages?${query.toString()}`);
  },
  sendMessage: (
    kind: ConversationKind,
    targetId: string,
    content: string,
    type: 'text' | 'image' = 'text',
    refs: EntityRef[] = [],
  ) =>
    request<Message>('/api/messages', {
      method: 'POST',
      body: { kind, targetId, content, type, refs },
    }),
  editMessage: (messageId: string, content: string) =>
    request<Message>(`/api/messages/${messageId}`, {
      method: 'PUT',
      body: { content },
    }),
  recallMessage: (messageId: string) =>
    request<Message>(`/api/messages/${messageId}`, { method: 'DELETE' }),
  likeMessage: (messageId: string) =>
    request<{ liked: boolean; likeCount: number }>(
      `/api/messages/${messageId}/like`,
      { method: 'POST' },
    ),
  markRead: (kind: ConversationKind, targetId: string) =>
    request<{ ok: boolean }>(
      `/api/messages/conversations/${kind}/${targetId}/read`,
      { method: 'PUT' },
    ),
  pinConversation: (
    kind: ConversationKind,
    targetId: string,
    pinned: boolean,
  ) =>
    request<{ pinned: boolean }>(
      `/api/messages/conversations/${kind}/${targetId}/pin`,
      { method: 'PUT', body: { pinned } },
    ),
  pinMessage: (circleId: string, messageId: string, pinned: boolean) =>
    request<{ pinned: boolean }>(
      `/api/messages/circles/${circleId}/pinned/${messageId}`,
      { method: 'PUT', body: { pinned } },
    ),

  // ---- photos & comments ----

  circlePhotos: (circleId: string) =>
    request<Photo[]>(`/api/photos/circles/${circleId}/photos`),
  photo: (photoId: string) => request<Photo>(`/api/photos/${photoId}`),
  uploadPhoto: (
    circleId: string,
    file: { uri: string; name: string; type: string },
  ) => {
    const formData = new FormData();
    formData.append('circleId', circleId);
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.type,
    } as unknown as Blob);
    return request<Photo>('/api/photos/upload', {
      method: 'POST',
      formData,
    });
  },
  comments: (photoId: string) =>
    request<Comment[]>(`/api/photos/${photoId}/comments`),
  comment: (photoId: string, content: string) =>
    request<Comment>(`/api/photos/${photoId}/comments`, {
      method: 'POST',
      body: { content },
    }),
  likeComment: (commentId: string) =>
    request<{ liked: boolean; likeCount: number }>(
      `/api/photos/comments/${commentId}/like`,
      { method: 'POST' },
    ),

  // ---- generic image upload (chat messages) ----

  uploadChatImage: (file: { uri: string; name: string; type: string }) => {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.type,
    } as unknown as Blob);
    return request<{ url: string }>('/api/uploads', {
      method: 'POST',
      formData,
    });
  },
};

/** Friends = starred circle members across all my circles (docs/02 §4.1). */
export async function listFriends(): Promise<CircleMember[]> {
  const circles = await api.listCircles();
  const starred: CircleMember[] = [];
  for (const circle of circles) {
    const members = await api.circleMembers(circle.id);
    for (const member of members) {
      if (member.isStarred) starred.push(member);
    }
  }
  return starred;
}

