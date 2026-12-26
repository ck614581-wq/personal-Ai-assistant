import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { executeTool, listTools } from '../services/toolService.ts';

export const toolRouter = Router();

const executeToolRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  args: z.unknown().optional(),
  confirmed: z.boolean().optional(),
});

toolRouter.get('/', (_req: Request, res: Response) => {
  res.json({ tools: listTools() });
});

toolRouter.post('/execute', async (req: Request, res: Response) => {
  const parsed = executeToolRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid tool execution request.' });
    return;
  }

  try {
    const result = await executeTool(parsed.data);
    const statusCode =
      result.status === 'executed'
        ? 200
        : result.status === 'confirmation_required'
        ? 409
        : result.status === 'not_found'
        ? 404
        : result.status === 'disabled'
        ? 403
        : 400;
    res.status(statusCode).json(result);
  } catch {
    res.status(500).json({ ok: false, error: 'Tool execution failed unexpectedly.' });
  }
});
