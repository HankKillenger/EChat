import { WS_URL } from './config';
import { emitEvent } from './events';
import type { ClientEvent, ConversationKind, ServerEvent } from '@yueju/shared';

const PING_INTERVAL_MS = 20_000;
const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;

/**
 * Self-built long-connection client (docs/04 §3):
 * token auth, heartbeat, exponential-backoff reconnect, and
 * pull-based compensation (screens refetch via REST after reconnect).
 * Server events are re-emitted through the app event bus as `ws:<type>`.
 */
class WsClient {
  private socket: WebSocket | null = null;
  private token: string | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private stopped = false;

  connect(token: string): void {
    this.stopped = false;
    this.token = token;
    this.open();
  }

  disconnect(): void {
    this.stopped = true;
    this.attempts = 0;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopHeartbeat();
    this.socket?.close();
    this.socket = null;
    this.token = null;
  }

  /** Reports a read watermark; also mirrored by the REST endpoint. */
  sendRead(kind: ConversationKind, targetId: string): void {
    this.send({ type: 'conversation.read', payload: { kind, targetId } });
  }

  private open(): void {
    if (!this.token) return;
    const socket = new WebSocket(`${WS_URL}?token=${encodeURIComponent(this.token)}`);
    this.socket = socket;

    socket.onopen = () => {
      this.attempts = 0;
      this.startHeartbeat();
    };

    socket.onmessage = (raw) => {
      try {
        const event = JSON.parse(String(raw.data)) as ServerEvent;
        emitEvent(`ws:${event.type}`, event.payload);
      } catch {
        // Ignore malformed frames.
      }
    };

    socket.onclose = () => {
      this.stopHeartbeat();
      if (!this.stopped) this.scheduleReconnect();
    };

    socket.onerror = () => {
      socket.close();
    };
  }

  private send(event: ClientEvent): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(event));
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      this.send({ type: 'ping', payload: { ts: Date.now() } });
    }, PING_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    const delay = Math.min(
      RECONNECT_BASE_MS * 2 ** this.attempts,
      RECONNECT_MAX_MS,
    );
    this.attempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.open();
    }, delay);
  }
}

export const wsClient = new WsClient();
