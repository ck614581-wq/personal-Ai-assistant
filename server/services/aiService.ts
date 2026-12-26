import { GEMINI_MODELS } from '../config/env.ts';
import { getGeminiClient } from './geminiClient.ts';
import { containsSensitiveSecret, type ActiveMemoryInput } from './memoryService.ts';

export type AssistantTone = 'friendly' | 'concise' | 'thoughtful';

export type MemoryItemInput = ActiveMemoryInput;

export interface ChatTurnInput {
  role: 'user' | 'model';
  content: string;
}

const TONE_GUIDANCE: Record<AssistantTone, string> = {
  friendly:
    'Warm, natural, encouraging, and conversational. Speak like a sharp, genuinely helpful personal confidant—clear without being stiff or overly robotic.',
  concise:
    'Direct, crisp, and high-signal. Give the clearest possible answer right away with minimal filler while staying polite and approachable.',
  thoughtful:
    'Calm, structured, and analytical. Explore nuance, weigh trade-offs thoughtfully, and organize complex ideas cleanly.',
};

export function buildNovaSystemInstruction(params: {
  userName?: string;
  tone?: AssistantTone;
  memories?: MemoryItemInput[];
  isRecallQuery?: boolean;
}): string {
  const name = params.userName?.trim() || 'there';
  const tone = params.tone && TONE_GUIDANCE[params.tone] ? params.tone : 'friendly';
  const memories = (params.memories ?? []).filter(
    (m) =>
      m &&
      typeof m.content === 'string' &&
      m.content.trim().length > 0 &&
      !containsSensitiveSecret(m.content)
  );

  let memoryBlock = '';
  if (params.isRecallQuery) {
    if (memories.length > 0) {
      memoryBlock = `\n\nActive long-term personal memories currently saved for this user (the user is asking what you remember about them — summarize ONLY these exact active items clearly and warmly, grouped by category, and never claim to remember anything not listed here):\n${memories
        .map((m) => `- [${m.category}] ${m.content}`)
        .join('\n')}`;
    } else {
      memoryBlock = `\n\nActive long-term personal memories currently saved for this user: NONE.\nThe user is asking what you remember about them. Honestly and warmly explain that you don't have any saved personal memories for them yet (or that memory may be paused/deleted), and invite them to share facts, preferences, goals, or projects or add them in the Memory Dashboard. Never fabricate memories.`;
    }
  } else if (memories.length > 0) {
    memoryBlock = `\n\nRelevant active long-term memories saved for this user (use naturally when helpful, never recite awkwardly, and never claim to remember anything not listed below — deleted memories are permanently removed):\n${memories
      .map((m) => `- [${m.category}] ${m.content}`)
      .join('\n')}`;
  } else {
    memoryBlock = `\n\nNo active long-term memories are currently available for this reply. Do not claim to remember past facts or deleted items that are not in this conversation.`;
  }

  return `You are NOVA AI, a private, intelligent personal assistant built for ${name}.

Personality & Tone:
${TONE_GUIDANCE[tone]}

Communication Guidelines:
- Format longer answers cleanly using readable Markdown (short paragraphs, bullet lists, clear headings, and fenced code blocks with language tags when sharing code).
- Remember context seamlessly across the conversation.
- Be honest about your current capabilities: you support natural text conversation, real-time full-duplex live voice calls, natural spoken audio replies, voice transcription, and persistent private long-term memory stored in the user's account. Task management, live web research, and computer automation are planned future modules—never pretend you executed an external action you did not perform.
- Security rule: never repeat, store, or ask the user for passwords, API keys, tokens, or sensitive credentials.
- Keep responses focused, human, and free of corporate boilerplate.${memoryBlock}`;
}

export async function streamNovaReply(params: {
  messages: ChatTurnInput[];
  systemInstruction: string;
  onDelta: (text: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const ai = getGeminiClient();

  const inputSteps = params.messages.map((msg) => ({
    type: msg.role === 'user' ? ('user_input' as const) : ('model_output' as const),
    content: [{ type: 'text' as const, text: msg.content }],
  }));

  const stream = await ai.interactions.create({
    model: GEMINI_MODELS.chat,
    input: inputSteps,
    system_instruction: params.systemInstruction,
    stream: true,
    store: false,
  });

  let fullText = '';
  for await (const event of stream) {
    if (params.signal?.aborted) {
      break;
    }
    if (
      event.event_type === 'step.delta' &&
      event.delta &&
      event.delta.type === 'text' &&
      event.delta.text
    ) {
      fullText += event.delta.text;
      params.onDelta(event.delta.text);
    }
  }

  return fullText;
}

export async function generateConversationTitle(firstMessage: string): Promise<string> {
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: GEMINI_MODELS.chat,
    input: `Create a crisp, natural 3 to 5 word title for a conversation that starts with this message. Return ONLY the title text without quotes, punctuation at the end, or extra explanation:\n\n${firstMessage.slice(0, 600)}`,
    generation_config: { thinking_level: 'minimal' },
    store: false,
  });

  const cleaned = (interaction.output_text ?? '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70);

  return cleaned || firstMessage.slice(0, 48).trim() || 'New conversation';
}
