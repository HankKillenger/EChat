import type { ServerEvent } from '@yueju/shared';
import { WebSocket } from 'ws';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { circleMembers } from '../db/schema.js';

/**
 * Online connection registry: userId -> live sockets.
 * Pull-based compensation on reconnect (docs/04 §3) keeps offline
 * delivery simple: no server-side queue, clients re-fetch via REST.
 */
export const online = new Map<string, Set<WebSocket>>();

export function registerConnection(userId: string, socket: WebSocket): void {
  let bucket = online.get(userId);
  if (!bucket) {
    bucket = new Set();
    online.set(userId, bucket);
  }
  bucket.add(socket);
}

export function unregisterConnection(userId: string, socket: WebSocket): void {
  const bucket = online.get(userId);
  if (!bucket) return;
  bucket.delete(socket);
  if (bucket.size === 0) online.delete(userId);
}

export function broadcastToUsers(
  userIds: Iterable<string>,
  event: ServerEvent,
): void {
  const payload = JSON.stringify(event);
  for (const userId of userIds) {
    const bucket = online.get(userId);
    if (!bucket) continue;
    for (const socket of bucket) {
      if (socket.readyState === WebSocket.OPEN) socket.send(payload);
    }
  }
}

/** Broadcasts to every online member of a circle (group chats). */
export async function broadcastToCircle(
  circleId: string,
  event: ServerEvent,
): Promise<void> {
  const members = await db
    .select({ userId: circleMembers.userId })
    .from(circleMembers)
    .where(eq(circleMembers.circleId, circleId));
  broadcastToUsers(
    members.map((row) => row.userId),
    event,
  );
}

/** Broadcasts to both sides of a direct conversation. */
export async function broadcastToDirect(
  senderId: string,
  receiverId: string,
  event: ServerEvent,
): Promise<void> {
  broadcastToUsers([senderId, receiverId], event);
}
