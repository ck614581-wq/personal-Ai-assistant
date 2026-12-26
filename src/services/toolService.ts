import { apiGetJson, apiPostJson } from './apiClient';

/**
 * Modular frontend Tool Execution Service client (Phase 1 foundation).
 */

export interface ToolDescriptor {
  name: string;
  description: string;
  phase: string;
  riskLevel: 'read' | 'write' | 'external';
  requiresConfirmation: boolean;
  enabled: boolean;
}

export interface ToolExecutionResponse {
  ok: boolean;
  toolName: string;
  status: 'executed' | 'confirmation_required' | 'not_found' | 'disabled' | 'invalid_args';
  data?: unknown;
  error?: string;
}

export async function fetchAvailableTools(): Promise<ToolDescriptor[]> {
  const res = await apiGetJson<{ tools?: ToolDescriptor[] }>('/api/tools', {
    fallbackError: 'Could not load available assistant tools.',
  });
  return Array.isArray(res.tools) ? res.tools : [];
}

export async function runTool(params: {
  name: string;
  args?: Record<string, unknown>;
  confirmed?: boolean;
}): Promise<ToolExecutionResponse> {
  return apiPostJson<ToolExecutionResponse>('/api/tools/execute', params, {
    fallbackError: 'Could not execute the requested tool.',
  });
}
