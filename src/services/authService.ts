import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, type Timestamp } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeDisplayName, VALIDATION_LIMITS } from '../lib/validation';
import type { AssistantTone, UserProfile } from '../types/nova';

function toMillis(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export function observeAuthState(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogleAccount(): Promise<void> {
  await signInWithPopup(auth, googleProvider);
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export function formatAuthError(err: unknown): string | null {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return null;
  }
  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the sign-in window. Please allow pop-ups and try again.';
  }
  return 'Could not complete Google sign-in. Please try again in a moment.';
}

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
