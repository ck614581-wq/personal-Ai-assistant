import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  extractMemorySuggestions,
  reconcileMemoriesFromTurn,
} from '../services/memoryService.ts';

export const memoryRouter = Router();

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

memoryRouter.post('/reconcile', async (req: Request, res: Response) => {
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
    res.json({ actions: [] });
  }
});

memoryRouter.post('/extract', async (req: Request, res: Response) => {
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
