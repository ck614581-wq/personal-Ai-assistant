import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  generateDocId,
  hasLikelySensitiveSecret,
  sanitizeDisplayName,
  sanitizeMemoryContent,
  sanitizeMessageContent,
  sanitizeSummary,
  sanitizeTitle,
  VALIDATION_LIMITS,
} from '../lib/validation';
import type {
  AssistantTone,
  ChatMessage,
  Conversation,
  MemoryCategory,
  MemorySource,
  MessageRole,
  PersonalMemory,
  UserProfile,
} from '../types/nova';

function toMillis(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

// ---- User Profile ----

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: data.uid,
        displayName: data.displayName,
        email: data.email,
        photoURL: data.photoURL,
        assistantTone: data.assistantTone ?? 'friendly',
        memoryEnabled: typeof data.memoryEnabled === 'boolean' ? data.memoryEnabled : true,
        autoMemoryEnabled:
          typeof data.autoMemoryEnabled === 'boolean' ? data.autoMemoryEnabled : true,
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    }

    const payload: Record<string, unknown> = {
      uid: user.uid,
      displayName: sanitizeDisplayName(user.displayName, user.email),
      assistantTone: 'friendly' as AssistantTone,
      memoryEnabled: true,
      autoMemoryEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.email && user.email.length >= 3 && user.email.length <= VALIDATION_LIMITS.emailMaxLength) {
      payload.email = user.email;
    }
    if (user.photoURL && user.photoURL.length <= VALIDATION_LIMITS.photoUrlMaxLength) {
      payload.photoURL = user.photoURL;
    }

    await setDoc(ref, payload);

    return {
      uid: user.uid,
      displayName: payload.displayName as string,
      email: payload.email as string | undefined,
      photoURL: payload.photoURL as string | undefined,
      assistantTone: 'friendly',
      memoryEnabled: true,
      autoMemoryEnabled: true,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: { assistantTone?: AssistantTone; memoryEnabled?: boolean; autoMemoryEnabled?: boolean }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---- Conversations ----

export function subscribeConversations(
  uid: string,
  onData: (conversations: Conversation[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'conversations';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(60)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Conversation[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: data.ownerId,
          title: data.title,
          summary: data.summary,
          messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
          archived: Boolean(data.archived),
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

export async function createConversation(uid: string, initialTitle: string): Promise<Conversation> {
  const id = generateDocId('conv');
  const path = `conversations/${id}`;
  const title = sanitizeTitle(initialTitle);
  try {
    await setDoc(doc(db, 'conversations', id), {
      ownerId: uid,
      title,
      messageCount: 0,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id,
      ownerId: uid,
      title,
      messageCount: 0,
      archived: false,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameConversation(conversationId: string, newTitle: string): Promise<void> {
  const path = `conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      title: sanitizeTitle(newTitle),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateConversationMeta(
  conversationId: string,
  meta: { title?: string; summary: string; messageCount: number }
): Promise<void> {
  const path = `conversations/${conversationId}`;
  const payload: Record<string, unknown> = {
    summary: sanitizeSummary(meta.summary),
    messageCount: Math.max(0, Math.min(50000, Math.floor(meta.messageCount))),
    updatedAt: serverTimestamp(),
  };
  if (meta.title !== undefined) {
    payload.title = sanitizeTitle(meta.title);
  }
  try {
    await updateDoc(doc(db, 'conversations', conversationId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteConversationWithMessages(
  uid: string,
  conversationId: string
): Promise<void> {
  const messagesPath = `conversations/${conversationId}/messages`;
  try {
    // Delete child messages in chunks while parent conversation still exists for rule verification
    const msgQuery = query(
      collection(db, messagesPath),
      where('ownerId', '==', uid),
      limit(450)
    );
    let snap = await getDocs(msgQuery);
    while (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      if (snap.docs.length < 450) break;
      snap = await getDocs(msgQuery);
    }

    await deleteDoc(doc(db, 'conversations', conversationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `conversations/${conversationId}`);
  }
}

// ---- Messages ----

export function subscribeMessages(
  uid: string,
  conversationId: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `conversations/${conversationId}/messages`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'asc'),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ChatMessage[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: data.ownerId,
          conversationId: data.conversationId,
          role: data.role as MessageRole,
          content: data.content,
          createdAtMs: toMillis(data.createdAt),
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

export async function addMessage(
  uid: string,
  conversationId: string,
  role: MessageRole,
  content: string
): Promise<ChatMessage> {
  const id = generateDocId('msg');
  const path = `conversations/${conversationId}/messages/${id}`;
  const cleanContent = sanitizeMessageContent(content);
  if (!cleanContent) {
    throw new Error('Message content cannot be empty.');
  }
  try {
    await setDoc(doc(db, 'conversations', conversationId, 'messages', id), {
      ownerId: uid,
      conversationId,
      role,
      content: cleanContent,
      createdAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: uid,
      conversationId,
      role,
      content: cleanContent,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---- Personal Memories ----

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
          source: data.source === 'auto' || data.source === 'manual' ? (data.source as MemorySource) : 'manual',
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
