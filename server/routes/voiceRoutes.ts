import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { formatGeminiErrorMessage } from '../services/geminiClient.ts';
import {
  NOVA_VOICES,
  synthesizeNovaSpeech,
  transcribeUserSpeech,
} from '../services/voiceService.ts';

export const voiceRouter = Router();

const speakRequestSchema = z.object({
  text: z.string().trim().min(1).max(16000),
  tone: z.enum(['friendly', 'concise', 'thoughtful']).optional(),
  voice: z.enum(NOVA_VOICES).optional(),
});

const transcribeRequestSchema = z.object({
  audioBase64: z.string().min(20).max(8_000_000),
  mimeType: z.string().trim().min(3).max(100),
});

voiceRouter.post('/speak', async (req: Request, res: Response) => {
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

voiceRouter.post('/transcribe', async (req: Request, res: Response) => {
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
    console.error(`[NOVA /api/voice/transcribe] status=${formatted.status} ${formatted.message}`);
    res.status(formatted.status).json({ error: formatted.message });
  }
});
