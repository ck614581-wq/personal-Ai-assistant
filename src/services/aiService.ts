import type { AssistantTone } from '../types/nova';
import { apiPostJson, getAuthHeaders, parseApiError } from './apiClient';

export interface ActiveMemoryPayload {
  id: string;
  category: string;
  content: string;
  pinned: boolean;
  updatedAtMs: number;
}

export interface StreamChatParams {
  messages: { role: 'user' | 'model'; content: string }[];
  userName?: string;
  tone: AssistantTone;
  memories: ActiveMemoryPayload[];
  signal: AbortSignal;
  onDelta: (accumulatedText: string) => void;
}

/**
 * Modular frontend AI Service handling streaming Gemini chat turns and title generation.
 */
export async function streamChatReply(params: StreamChatParams): Promise<string> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      messages: params.messages.slice(-30),
      userName: params.userName,
      tone: params.tone,
      memories: params.memories,
    }),
  });

  if (!response.ok || !response.body) {
    throw new Error(
      await parseApiError(response, 'NOVA could not reach Gemini right now. Please try again.')
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';

  const processSseChunk = (chunk: string) => {
    const trimmed = chunk.trim();
    if (!trimmed.startsWith('data:')) return;
    const jsonStr = trimmed.slice(5).trim();
    if (!jsonStr) return;

    let event: { type: string; text?: string; message?: string };
    try {
      event = JSON.parse(jsonStr);
    } catch {
      return;
    }

    if (event.type === 'delta' && event.text) {
      accumulated += event.text;
      params.onDelta(accumulated);
    } else if (event.type === 'error') {
      throw new Error(event.message || 'An error occurred while generating the reply.');
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n\n');
    buffer = lines.pop() ?? '';

    for (const chunk of lines) {
      processSseChunk(chunk);
    }
  }

  if (buffer.trim()) {
    processSseChunk(buffer);
  }

  return accumulated.trim();
}

export async function generateChatTitle(firstMessage: string): Promise<string | undefined> {
  try {
    const data = await apiPostJson<{ title?: string }>('/api/chat/title', { firstMessage });
    return data.title;
  } catch {
    return undefined;
  }
}
