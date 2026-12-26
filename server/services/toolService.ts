import { z } from 'zod';

/**
 * Modular Tool Execution Service foundation (Phase 1).
 *
 * Defines typed tool descriptors, permission/confirmation gates, and safe read-only
 * diagnostic tools. Mutating tools (tasks, web research, computer automation) plug into
 * this registry in Phases 2–4 and require explicit user confirmation.
 */

export type ToolRiskLevel = 'read' | 'write' | 'external';

export interface ToolDefinition<TArgs = Record<string, unknown>, TResult = unknown> {
  name: string;
  description: string;
  phase: 'Phase 1' | 'Phase 2' | 'Phase 3' | 'Phase 4';
  riskLevel: ToolRiskLevel;
  requiresConfirmation: boolean;
  enabled: boolean;
  argsSchema: z.ZodType<TArgs>;
  execute: (args: TArgs) => Promise<TResult> | TResult;
}

export interface PublicToolDescriptor {
  name: string;
  description: string;
  phase: string;
  riskLevel: ToolRiskLevel;
  requiresConfirmation: boolean;
  enabled: boolean;
}

export interface ToolExecutionResult {
  ok: boolean;
  toolName: string;
  status: 'executed' | 'confirmation_required' | 'not_found' | 'disabled' | 'invalid_args';
  data?: unknown;
  error?: string;
}

const getCurrentTimeArgsSchema = z.object({
  timeZone: z.string().trim().min(1).max(64).optional(),
});

const listCapabilitiesArgsSchema = z.object({}).strict();

const TOOL_REGISTRY: ToolDefinition<any, any>[] = [
  {
    name: 'get_current_time',
    description: 'Returns the current ISO timestamp and formatted local time for an optional IANA timezone.',
    phase: 'Phase 1',
    riskLevel: 'read',
    requiresConfirmation: false,
    enabled: true,
    argsSchema: getCurrentTimeArgsSchema,
    execute: (args: z.infer<typeof getCurrentTimeArgsSchema>) => {
      const now = new Date();
      const tz = args.timeZone || 'UTC';
      let formatted = now.toISOString();
      let resolvedTz = 'UTC';
      try {
        formatted = new Intl.DateTimeFormat('en-US', {
          dateStyle: 'full',
          timeStyle: 'long',
          timeZone: tz,
        }).format(now);
        resolvedTz = tz;
      } catch {
        formatted = now.toUTCString();
      }
      return {
        iso: now.toISOString(),
        timeZone: resolvedTz,
        formatted,
      };
    },
  },
  {
    name: 'list_assistant_modules',
    description: 'Lists NOVA AI backend service modules and their current phase readiness.',
    phase: 'Phase 1',
    riskLevel: 'read',
    requiresConfirmation: false,
    enabled: true,
    argsSchema: listCapabilitiesArgsSchema,
    execute: () => ({
      architectureVersion: '1.0.0-phase1',
      services: [
        { id: 'ai', name: 'AI Service', status: 'active' },
        { id: 'voice', name: 'Voice & Gemini Live Service', status: 'active' },
        { id: 'memory', name: 'Long-Term Memory Service', status: 'active' },
        { id: 'auth', name: 'Authentication Service', status: 'active' },
        { id: 'tools', name: 'Tool Execution Service', status: 'foundation' },
      ],
    }),
  },
];

export function listTools(): PublicToolDescriptor[] {
  return TOOL_REGISTRY.map((t) => ({
    name: t.name,
    description: t.description,
    phase: t.phase,
    riskLevel: t.riskLevel,
    requiresConfirmation: t.requiresConfirmation,
    enabled: t.enabled,
  }));
}

export async function executeTool(params: {
  name: string;
  args?: unknown;
  confirmed?: boolean;
}): Promise<ToolExecutionResult> {
  const tool = TOOL_REGISTRY.find((t) => t.name === params.name);
  if (!tool) {
    return {
      ok: false,
      toolName: params.name,
      status: 'not_found',
      error: `Tool "${params.name}" is not registered.`,
    };
  }
  if (!tool.enabled) {
    return {
      ok: false,
      toolName: tool.name,
      status: 'disabled',
      error: `Tool "${tool.name}" is currently disabled.`,
    };
  }
  if (tool.requiresConfirmation && !params.confirmed) {
    return {
      ok: false,
      toolName: tool.name,
      status: 'confirmation_required',
      error: `Tool "${tool.name}" requires explicit user confirmation before execution.`,
    };
  }

  const parsed = tool.argsSchema.safeParse(params.args ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      toolName: tool.name,
      status: 'invalid_args',
      error: 'Invalid tool arguments provided.',
    };
  }

  const data = await tool.execute(parsed.data);
  return {
    ok: true,
    toolName: tool.name,
    status: 'executed',
    data,
  };
}
