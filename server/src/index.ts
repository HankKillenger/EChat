import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { mkdirSync } from 'node:fs';
import { config } from './config.js';
import { authRoutes } from './routes/auth.js';
import { circlesRoutes } from './routes/circles.js';
import { messagesRoutes } from './routes/messages.js';
import { photosRoutes } from './routes/photos.js';
import { uploadsRoutes } from './routes/uploads.js';
import { initWebSocket } from './ws/gateway.js';

/**
 * EChat server entry (docs/04 §1): Hono app + self-built WebSocket gateway,
 * photos served from the local volume, PostgreSQL as the single datastore.
 */
const app = new Hono();

app.use('*', cors());

app.get('/', (c) => c.text('EChat API is running'));

app.route('/api/auth', authRoutes);
app.route('/api/circles', circlesRoutes);
app.route('/api/messages', messagesRoutes);
app.route('/api/photos', photosRoutes);
app.route('/api/uploads', uploadsRoutes);

// Photos on the server local volume (docs/04 §7).
mkdirSync(config.uploadDir, { recursive: true });
app.use(
  '/uploads/*',
  serveStatic({
    root: config.uploadDir,
    rewriteRequestPath: (path) => path.replace(/^\/uploads/, ''),
  }),
);

const server = serve({ fetch: app.fetch, port: config.port });
initWebSocket(server);

console.log(`[yueju] server listening on http://localhost:${config.port}`);
