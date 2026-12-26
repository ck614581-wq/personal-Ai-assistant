import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  generateDocId,
  hasLikelySensitiveSecret,
  sanitizeMemoryContent,
} from '../lib/validation';
import type {
  MemoryCategory,
  MemoryReconcileAction,
  MemorySource,
  PersonalMemory,
} from '../types/nova';
import { apiPostJson } from './apiClient';

function toMillis(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export function subscribeMemories(
  uid: string,
  onData: (memories: PersonalMemory[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'memories';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: PersonalMemory[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: data.ownerId,
          category: data.category as MemoryCategory,
          content: data.content,
          source:
            data.source === 'auto' || data.source === 'manual'
              ? (data.source as MemorySource)
              : 'manual',
          sourceConversationId: data.sourceConversationId,
          pinned: Boolean(data.pinned),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );
}

export async function createMemory(
  uid: string,
  input: {
    category: MemoryCategory;
    content: string;
    pinned?: boolean;
    source?: MemorySource;
    sourceConversationId?: string;
  }
): Promise<PersonalMemory> {
  const id = generateDocId('mem');
  const path = `memories/${id}`;
  const cleanContent = sanitizeMemoryContent(input.content);
  if (!cleanContent) {
    throw new Error('Memory text cannot be empty.');
  }
  if (hasLikelySensitiveSecret(cleanContent)) {
    throw new Error(
      'For your security, passwords, API keys, tokens, and sensitive numbers cannot be saved as memories.'
    );
  }
  const source: MemorySource = input.source ?? 'manual';
  const payload: Record<string, unknown> = {
    ownerId: uid,
    category: input.category,
    content: cleanContent,
    source,
    pinned: Boolean(input.pinned),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.sourceConversationId) {
    payload.sourceConversationId = input.sourceConversationId;
  }

  try {
    await setDoc(doc(db, 'memories', id), payload);
    const now = Date.now();
    return {
      id,
      ownerId: uid,
      category: input.category,
      content: cleanContent,
      source,
      sourceConversationId: input.sourceConversationId,
      pinned: Boolean(input.pinned),
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemory(
  memoryId: string,
  updates: {
    category?: MemoryCategory;
    content?: string;
    pinned?: boolean;
    source?: MemorySource;
    sourceConversationId?: string;
  }
): Promise<void> {
  const path = `memories/${memoryId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.category !== undefined) {
    payload.category = updates.category;
  }
  if (updates.content !== undefined) {
    const clean = sanitizeMemoryContent(updates.content);
    if (!clean) {
      throw new Error('Memory text cannot be empty.');
    }
    if (hasLikelySensitiveSecret(clean)) {
      throw new Error(
        'For your security, passwords, API keys, tokens, and sensitive numbers cannot be saved as memories.'
      );
    }
    payload.content = clean;
  }
  if (updates.pinned !== undefined) {
    payload.pinned = updates.pinned;
  }
  if (updates.source !== undefined) {
    payload.source = updates.source;
  }
  if (updates.sourceConversationId !== undefined) {
    payload.sourceConversationId = updates.sourceConversationId;
  }
  try {
    await updateDoc(doc(db, 'memories', memoryId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemory(memoryId: string): Promise<void> {
  const path = `memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'memories', memoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface ReconcileMemoryResponse {
  actions?: MemoryReconcileAction[];
  skippedReason?: string;
}

export async function requestMemoryReconciliation(params: {
  userMessage: string;
  assistantReply?: string;
  existingMemories: { id: string; category: string; content: string; pinned?: boolean }[];
}): Promise<ReconcileMemoryResponse> {
  return apiPostJson<ReconcileMemoryResponse>('/api/memory/reconcile', {
    userMessage: params.userMessage.slice(0, 2000),
    assistantReply: params.assistantReply?.slice(0, 4000),
    existingMemories: params.existingMemories.slice(0, 80),
  });
}
