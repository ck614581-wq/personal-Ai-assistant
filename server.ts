import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { SERVER_CONFIG } from './server/config/env.ts';
import { attachAuthContext } from './server/middleware/authMiddleware.ts';
import { apiRateLimiter, securityHeaders } from './server/middleware/security.ts';
import { chatRouter } from './server/routes/chatRoutes.ts';
import { healthRouter } from './server/routes/healthRoutes.ts';
import { memoryRouter } from './server/routes/memoryRoutes.ts';
import { toolRouter } from './server/routes/toolRoutes.ts';
import { voiceRouter } from './server/routes/voiceRoutes.ts';
import { attachLiveWebSocketBridge } from './server/websocket/liveBridge.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global security headers & lightweight API protection
  app.use(securityHeaders);
  app.use('/api', apiRateLimiter, attachAuthContext);

  // Allow larger base64 audio payloads strictly on the transcription route
  app.use('/api/voice/transcribe', express.json({ limit: SERVER_CONFIG.transcribeBodyLimit }));
  app.use(express.json({ limit: SERVER_CONFIG.jsonBodyLimit }));

  // Modular domain API routers
  app.use('/api', healthRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/voice', voiceRouter);
  app.use('/api/memory', memoryRouter);
  app.use('/api/tools', toolRouter);

  // Mount Vite middleware in development, static dist in production
  if (!SERVER_CONFIG.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachLiveWebSocketBridge(httpServer);

  httpServer.listen(SERVER_CONFIG.port, '0.0.0.0', () => {
    console.log(
      `NOVA AI modular server listening on http://localhost:${SERVER_CONFIG.port} (Live WS: /api/live)`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start NOVA AI server:', err);
  process.exit(1);
});
