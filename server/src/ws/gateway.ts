import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { verify } from 'hono/jwt';
import { WebSocket, WebSocketServer } from 'ws';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { lastReads } from '../db/schema.js';
import {
  broadcastToUsers,
  registerConnection,
  unregisterConnection,
} from './broadcast.js';
import type { ClientEvent } from '@yueju/shared';

const HEARTBEAT_INTERVAL_MS = 30_000;

/** Minimal structural type for the HTTP server hosting the WS upgrade. */
interface UpgradeTarget {
  on(
    event: 'upgrade',
    listener: (request: IncomingMessage, socket: Duplex, head: Buffer) => void,
  ): unknown;
}

/**
 * Self-built WebSocket gateway (docs/04 §3):
 * - token auth via query param (?token=)
 * - message events broadcast to online members; ack ignored server-side
 * - ping/pong heartbeat, stale connections terminated
 * - conversation.read updates the read watermark in DB
 */
export function initWebSocket(server: UpgradeTarget): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      void authenticateAndAttach(ws, url.searchParams.get('token'));
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const state = client as WebSocket & { isAlive?: boolean };
      if (state.isAlive === false) {
        state.terminate();
        continue;
      }
      state.isAlive = false;
      state.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => clearInterval(heartbeat));
}

async function authenticateAndAttach(
  socket: WebSocket,
  token: string | null,
): Promise<void> {
  if (!token) {
    socket.close(4001, 'missing token');
    return;
  }
  let userId: string;
  try {
    const payload = await verify(token, config.jwtSecret, 'HS256');
    userId = payload.sub as string;
    if (!userId) throw new Error('bad token');
  } catch {
    socket.close(4001, 'invalid token');
    return;
  }

  const state = socket as WebSocket & { isAlive?: boolean };
  state.isAlive = true;
  state.on('pong', () => {
    state.isAlive = true;
  });

  registerConnection(userId, state);

  state.on('message', (raw) => {
    void handleEvent(userId, raw.toString()).catch((error) =>
      console.error('[ws] event handler error:', error),
    );
  });

  state.on('close', () => unregisterConnection(userId, state));
  state.on('error', () => unregisterConnection(userId, state));
}

async function handleEvent(userId: string, raw: string): Promise<void> {
  let event: ClientEvent;
  try {
    event = JSON.parse(raw) as ClientEvent;
  } catch {
    return;
  }
  switch (event.type) {
    case 'ping': {
      broadcastToUsers([userId], {
        type: 'pong',
        payload: { ts: event.payload.ts },
      });
      break;
    }
    case 'conversation.read': {
      const { kind, targetId } = event.payload;
      const now = new Date();
      await db
        .insert(lastReads)
        .values({ userId, kind, targetId, readAt: now })
        .onConflictDoUpdate({
          target: [lastReads.userId, lastReads.kind, lastReads.targetId],
          set: { readAt: now },
        });
      break;
    }
    case 'message.ack':
      // MVP: online delivery only; ack is a no-op server-side (docs/04 §3).
      break;
    default:
      break;
  }
}
