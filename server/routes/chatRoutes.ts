import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  buildNovaSystemInstruction,
  generateConversationTitle,
  streamNovaReply,
} from '../services/aiService.ts';
import { formatGeminiErrorMessage } from '../services/geminiClient.ts';
import { retrieveRelevantMemories } from '../services/memoryService.ts';

export const chatRouter = Router();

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

chatRouter.post('/stream', async (req: Request, res: Response) => {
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

chatRouter.post('/title', async (req: Request, res: Response) => {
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
