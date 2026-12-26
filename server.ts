import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import {
  buildNovaSystemInstruction,
  extractMemorySuggestions,
  formatGeminiErrorMessage,
  generateConversationTitle,
  NOVA_VOICES,
  reconcileMemoriesFromTurn,
  streamNovaReply,
  synthesizeNovaSpeech,
  transcribeUserSpeech,
} from './server/gemini.ts';
import { retrieveRelevantMemories } from './server/memoryEngine.ts';
import { attachLiveWebSocketBridge } from './server/liveBridge.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const chatMessageSchema = z.object({
  role: z.enum(['user', 'model']),
  content: z.string().trim().min(1).max(16000),
});

const memoryItemSchema = z.object({
  id: z.string().trim().max(128).optional(),
  category: z.enum(['preference', 'fact', 'goal', 'project', 'routine']),
  content: z.string().trim().min(1).max(600),
  pinned: z.boolean().optional(),
  updatedAtMs: z.number().optional(),
});

const chatStreamRequestSchema = z.object({
  messages: z.array(chatMessageSchema).min(1).max(30),
  userName: z.string().trim().max(100).optional(),
  tone: z.enum(['friendly', 'concise', 'thoughtful']).optional(),
  memories: z.array(memoryItemSchema).max(100).optional(),
});

const titleRequestSchema = z.object({
  firstMessage: z.string().trim().min(1).max(2000),
});

const extractMemorySchema = z.object({
  userMessage: z.string().trim().min(1).max(2000),
  existingMemories: z.array(z.string().max(600)).max(100).optional(),
});

const reconcileMemorySchema = z.object({
  userMessage: z.string().trim().min(1).max(2000),
  assistantReply: z.string().trim().max(4000).optional(),
  existingMemories: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(128),
        category: z.enum(['preference', 'fact', 'goal', 'project', 'routine']),
        content: z.string().trim().min(1).max(600),
        pinned: z.boolean().optional(),
      })
    )
    .max(100)
    .optional(),
});

const speakRequestSchema = z.object({
  text: z.string().trim().min(1).max(16000),
  tone: z.enum(['friendly', 'concise', 'thoughtful']).optional(),
  voice: z.enum(NOVA_VOICES).optional(),
});

const transcribeRequestSchema = z.object({
  audioBase64: z.string().min(20).max(8_000_000),
  mimeType: z.string().trim().min(3).max(100),
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  // Allow larger base64 audio payloads strictly on the transcription route
  app.use('/api/voice/transcribe', express.json({ limit: '10mb' }));
  app.use(express.json({ limit: '1mb' }));

  // Lightweight health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Streaming multi-turn Gemini chat endpoint (SSE)
  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const parsed = chatStreamRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid chat request payload.' });
      return;
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const latestUserMessage =
        [...parsed.data.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
      const { selected: relevantMemories, isRecallQuery } = retrieveRelevantMemories(
        parsed.data.memories ?? [],
        latestUserMessage,
        24
      );

      const systemInstruction = buildNovaSystemInstruction({
        userName: parsed.data.userName,
        tone: parsed.data.tone,
        memories: relevantMemories,
        isRecallQuery,
      });

      const fullText = await streamNovaReply({
        messages: parsed.data.messages,
        systemInstruction,
        signal: abortController.signal,
        onDelta: (text) => {
          writeEvent({ type: 'delta', text });
        },
      });

      if (!abortController.signal.aborted) {
        if (!fullText.trim()) {
          writeEvent({
            type: 'error',
            message: 'Gemini returned an empty response. Please try sending your message again.',
            status: 502,
          });
        } else {
          writeEvent({ type: 'done' });
        }
      }
    } catch (error) {
      const formatted = formatGeminiErrorMessage(error);
      console.error(`[NOVA /api/chat/stream] status=${formatted.status} ${formatted.message}`);
      if (!abortController.signal.aborted) {
        writeEvent({ type: 'error', message: formatted.message, status: formatted.status });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Auto-generate crisp conversation title from first prompt
  app.post('/api/chat/title', async (req: Request, res: Response) => {
    const parsed = titleRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid title request.' });
      return;
    }

    try {
      const title = await generateConversationTitle(parsed.data.firstMessage);
      res.json({ title });
    } catch (error) {
      const formatted = formatGeminiErrorMessage(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Reconcile durable long-term memories (create new, update outdated, handle explicit forget)
  app.post('/api/memory/reconcile', async (req: Request, res: Response) => {
    const parsed = reconcileMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid memory reconciliation request.' });
      return;
    }

    try {
      const result = await reconcileMemoriesFromTurn({
        userMessage: parsed.data.userMessage,
        assistantReply: parsed.data.assistantReply,
        existingMemories: parsed.data.existingMemories ?? [],
      });
      res.json(result);
    } catch {
      // Non-critical background helper; never interrupt the user's conversation
      res.json({ actions: [] });
    }
  });

  // Backwards-compatible memory extraction endpoint
  app.post('/api/memory/extract', async (req: Request, res: Response) => {
    const parsed = extractMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid memory extraction request.' });
      return;
    }

    try {
      const memories = await extractMemorySuggestions({
        userMessage: parsed.data.userMessage,
        existingMemories: parsed.data.existingMemories ?? [],
      });
      res.json({ memories });
    } catch {
      res.json({ memories: [] });
    }
  });

  // Natural-sounding spoken audio via Gemini 3.8 Flash Lite TTS (returns WAV bytes)
  app.post('/api/voice/speak', async (req: Request, res: Response) => {
    const parsed = speakRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid speech synthesis request.' });
      return;
    }

    try {
      const { wavBuffer, mimeType } = await synthesizeNovaSpeech({
        text: parsed.data.text,
        tone: parsed.data.tone,
        voice: parsed.data.voice,
      });
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Length', String(wavBuffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.send(wavBuffer);
    } catch (error) {
      const formatted = formatGeminiErrorMessage(error);
      console.error(`[NOVA /api/voice/speak] status=${formatted.status} ${formatted.message}`);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Accurate speech-to-text via Gemini 3.5 Transcribe
  app.post('/api/voice/transcribe', async (req: Request, res: Response) => {
      const parsed = transcribeRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid audio recording payload.' });
        return;
      }

      try {
        const transcript = await transcribeUserSpeech({
          audioBase64: parsed.data.audioBase64,
          mimeType: parsed.data.mimeType,
        });
        res.json({ transcript });
      } catch (error) {
        const formatted = formatGeminiErrorMessage(error);
        console.error(
          `[NOVA /api/voice/transcribe] status=${formatted.status} ${formatted.message}`
        );
        res.status(formatted.status).json({ error: formatted.message });
      }
  });

  // Mount Vite middleware in development, static dist in production
  if (!isProduction) {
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NOVA AI server listening on http://localhost:${PORT} (Live WS: /api/live)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NOVA AI server:', err);
  process.exit(1);
});
