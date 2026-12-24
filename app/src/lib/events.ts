/** Minimal pub/sub event bus bridging the WebSocket client and screens. */
type Handler = (payload: unknown) => void;

const listeners = new Map<string, Set<Handler>>();

export function subscribeEvent(event: string, handler: Handler): () => void {
  let bucket = listeners.get(event);
  if (!bucket) {
    bucket = new Set();
    listeners.set(event, bucket);
  }
  bucket.add(handler);
  return () => {
    bucket?.delete(handler);
  };
}

export function emitEvent(event: string, payload: unknown): void {
  const bucket = listeners.get(event);
  if (!bucket) return;
  for (const handler of bucket) handler(payload);
}
