import {
  collection,
  deleteDoc,
  doc,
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
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  generateDocId,
  sanitizeMessageContent,
  sanitizeSummary,
  sanitizeTitle,
} from '../lib/validation';
import type { ChatMessage, Conversation, MessageRole } from '../types/nova';

function toMillis(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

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
