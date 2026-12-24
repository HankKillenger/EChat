import { randomUUID } from 'node:crypto';
import type { Message } from '@yueju/shared';
import type { MessageRow } from '../db/schema.js';
import type { User } from '@yueju/shared';

/**
 * 6-char invite code. Ambiguous characters (0/O/1/I) are excluded so codes
 * are readable when copied from a landing page or typed by hand.
 */
const INVITE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateInviteCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return code;
}

export function newId(): string {
  return randomUUID();
}

/** Maps a message row plus its sender to the shared wire format. */
export function toMessageDto(row: MessageRow, sender: User | null): Message {
  return {
    id: row.id,
    senderId: row.senderId,
    sender,
    circleId: row.circleId,
    receiverId: row.receiverId,
    type: row.type as Message['type'],
    content: row.content,
    refs: (row.refs ?? []) as Message['refs'],
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}
