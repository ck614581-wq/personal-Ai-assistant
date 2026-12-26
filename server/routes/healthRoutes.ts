import { Router, type Request, type Response } from 'express';
import { GEMINI_MODELS } from '../config/env.ts';
import { listTools } from '../services/toolService.ts';

export const healthRouter = Router();

healthRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    architecture: 'modular-phase1',
    services: {
      ai: { status: 'ready', model: GEMINI_MODELS.chat },
      voice: { status: 'ready', ttsModel: GEMINI_MODELS.tts, transcribeModel: GEMINI_MODELS.transcribe },
      live: { status: 'ready', model: GEMINI_MODELS.live },
      memory: { status: 'ready' },
      tools: { status: 'foundation', count: listTools().length },
    },
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
});
