export type AssistantTone = 'friendly' | 'concise' | 'thoughtful';

export type MemoryCategory = 'preference' | 'fact' | 'goal' | 'project' | 'routine';

export type MemorySource = 'manual' | 'auto';

export type MessageRole = 'user' | 'model';

export type AppView = 'chat' | 'memory' | 'settings';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  assistantTone: AssistantTone;
  memoryEnabled: boolean;
  autoMemoryEnabled: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Conversation {
  id: string;
  ownerId: string;
  title: string;
  summary?: string;
  messageCount: number;
  archived: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  createdAtMs: number;
}

export interface PersonalMemory {
  id: string;
  ownerId: string;
  category: MemoryCategory;
  content: string;
  source?: MemorySource;
  sourceConversationId?: string;
  pinned: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SuggestedMemory {
  category: MemoryCategory;
  content: string;
}

export interface MemoryReconcileAction {
  action: 'create' | 'update' | 'delete';
  targetId?: string;
  category?: MemoryCategory;
  content?: string;
  reason?: string;
}

export interface MemoryActivityNotice {
  id: string;
  kind: 'created' | 'updated' | 'deleted' | 'blocked';
  label: string;
  content?: string;
}
