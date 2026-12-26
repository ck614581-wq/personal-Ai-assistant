import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { User } from 'firebase/auth';
import {
  ensureUserProfile,
  formatAuthError,
  observeAuthState,
  signInWithGoogleAccount,
  signOutAccount,
  updateUserPreferences,
} from '../services/authService';
import type { AssistantTone, UserProfile } from '../types/nova';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  savePreferences: (updates: {
    assistantTone?: AssistantTone;
    memoryEnabled?: boolean;
    autoMemoryEnabled?: boolean;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = observeAuthState(async (firebaseUser) => {
      if (!active) return;
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const loaded = await ensureUserProfile(firebaseUser);
          if (active) {
            setProfile(loaded);
          }
        } catch (err) {
          console.error('Failed to load user profile:', err);
          if (active) {
            setAuthError('Signed in, but could not load your private profile. Please refresh.');
          }
        }
      } else {
        setProfile(null);
      }
      if (active) {
        setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogleAccount();
    } catch (err: unknown) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOutAccount();
  }, []);

  const savePreferences = useCallback(
    async (updates: {
      assistantTone?: AssistantTone;
      memoryEnabled?: boolean;
      autoMemoryEnabled?: boolean;
    }) => {
      if (!user) return;
      await updateUserPreferences(user.uid, updates);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              ...updates,
              updatedAtMs: Date.now(),
            }
          : prev
      );
    },
    [user]
  );

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        signingIn,
        authError,
        clearAuthError,
        signInWithGoogle,
        signOutUser,
        savePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside FirebaseProvider');
  }
  return ctx;
}
