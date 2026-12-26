import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Brain,
  Loader2,
  Mic,
  MicOff,
  PanelLeft,
  Pause,
  Phone,
  PhoneOff,
  Play,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FirebaseProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { MessageBubble } from './components/MessageBubble';
import { MemoryVault } from './components/MemoryVault';
import { LiveVoiceOverlay } from './components/LiveVoiceOverlay';
import { VoiceWaveform } from './components/VoiceWaveform';
import { RoadmapSettingsView } from './components/RoadmapSettingsView';
import { ConfirmModal } from './components/ConfirmModal';
import { NovaAvatar } from './components/NovaAvatar';
import { useGeminiLive } from './hooks/useGeminiLive';
import { useVoicePlayer } from './hooks/useVoicePlayer';
import { useVoiceRecorder } from './hooks/useVoiceRecorder';
import { getVoiceCharacter, type NovaVoiceName } from './lib/voiceCharacters';
import {
  addMessage,
  createConversation,
  createMemory,
  deleteConversationWithMessages,
  deleteMemory,
  renameConversation,
  subscribeConversations,
  subscribeMemories,
  subscribeMessages,
  updateConversationMeta,
  updateMemory,
} from './services/firestoreService';
import type {
  AppView,
  AssistantTone,
  ChatMessage,
  Conversation,
  MemoryActivityNotice,
  MemoryReconcileAction,
  PersonalMemory,
} from './types/nova';

const STARTER_PROMPTS = [
  'Help me plan a calm, productive schedule for tomorrow.',
  'Explain how compound interest works with a clear example.',
  'Brainstorm 5 creative weekend ideas I can do locally.',
  'Help me rewrite an important email so it sounds warm and clear.',
];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function NovaWorkspace() {
  const {
    user,
    profile,
    authReady,
    signingIn,
    authError,
    clearAuthError,
    signInWithGoogle,
    signOutUser,
    savePreferences,
  } = useAuth();

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [activeView, setActiveView] = useState<AppView>('chat');

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<PersonalMemory[]>([]);

  const [composerText, setComposerText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [optimisticUserMsg, setOptimisticUserMsg] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [memoryNotices, setMemoryNotices] = useState<MemoryActivityNotice[]>([]);

  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);
  const [deletingConv, setDeletingConv] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const messagesLengthRef = useRef(0);
  const liveSaveChainRef = useRef<Promise<void>>(Promise.resolve());
  const deletedMemoryIdsRef = useRef<Set<string>>(new Set());
  const memoriesRef = useRef<PersonalMemory[]>([]);

  const uid = user?.uid ?? null;
  const activeTone: AssistantTone = profile?.assistantTone ?? 'friendly';
  const memoryEnabled = profile?.memoryEnabled ?? true;
  const autoMemoryEnabled = profile?.autoMemoryEnabled ?? true;

  const voicePlayer = useVoicePlayer(activeTone);
  const voiceRecorder = useVoiceRecorder();

  const visibleMemories = useMemo(
    () => memories.filter((m) => !deletedMemoryIdsRef.current.has(m.id)),
    [memories]
  );

  const activeMemories = useMemo(
    () =>
      memoryEnabled
        ? [...visibleMemories]
            .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAtMs - a.updatedAtMs)
            .slice(0, 100)
            .map((m) => ({
              id: m.id,
              category: m.category,
              content: m.content,
              pinned: m.pinned,
              updatedAtMs: m.updatedAtMs,
            }))
        : [],
    [memoryEnabled, visibleMemories]
  );

  useEffect(() => {
    memoriesRef.current = visibleMemories;
  }, [visibleMemories]);

  const pushMemoryNotice = useCallback((notice: Omit<MemoryActivityNotice, 'id'>) => {
    const id = `mn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    setMemoryNotices((prev) => [...prev.slice(-2), { ...notice, id }]);
    window.setTimeout(() => {
      setMemoryNotices((prev) => prev.filter((item) => item.id !== id));
    }, 6000);
  }, []);

  const reconcileTurnMemories = useCallback(
    async (params: { userMessage: string; assistantReply?: string; conversationId?: string }) => {
      if (!uid || !autoMemoryEnabled) return;
      const cleanUser = params.userMessage.trim();
      if (cleanUser.length < 12) return;

      const currentSnapshot = memoriesRef.current
        .filter((m) => !deletedMemoryIdsRef.current.has(m.id))
        .slice(0, 80)
        .map((m) => ({
          id: m.id,
          category: m.category,
          content: m.content,
          pinned: m.pinned,
        }));

      try {
        const res = await fetch('/api/memory/reconcile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userMessage: cleanUser.slice(0, 2000),
            assistantReply: params.assistantReply?.slice(0, 4000),
            existingMemories: currentSnapshot,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          actions?: MemoryReconcileAction[];
          skippedReason?: string;
        };

        if (data.skippedReason === 'sensitive_content_blocked') {
          pushMemoryNotice({
            kind: 'blocked',
            label: 'Sensitive details were skipped and never saved to memory.',
          });
          return;
        }

        const actions = Array.isArray(data.actions) ? data.actions : [];
        for (const act of actions) {
          if (act.action === 'create' && act.category && act.content) {
            await createMemory(uid, {
              category: act.category,
              content: act.content,
              source: 'auto',
              sourceConversationId: params.conversationId,
            });
            pushMemoryNotice({
              kind: 'created',
              label: 'Saved to memory',
              content: act.content,
            });
          } else if (
            act.action === 'update' &&
            act.targetId &&
            act.category &&
            act.content &&
            !deletedMemoryIdsRef.current.has(act.targetId)
          ) {
            await updateMemory(act.targetId, {
              category: act.category,
              content: act.content,
              source: 'auto',
              ...(params.conversationId ? { sourceConversationId: params.conversationId } : {}),
            });
            pushMemoryNotice({
              kind: 'updated',
              label: 'Updated memory',
              content: act.content,
            });
          } else if (act.action === 'delete' && act.targetId) {
            deletedMemoryIdsRef.current.add(act.targetId);
            await deleteMemory(act.targetId);
            pushMemoryNotice({
              kind: 'deleted',
              label: 'Removed from memory',
            });
          }
        }
      } catch {
        // Non-critical background curation; never disrupt chat or live voice
      }
    },
    [uid, autoMemoryEnabled, pushMemoryNotice]
  );

  const handleLiveTurnComplete = useCallback(
    (turn: { userText: string; assistantText: string }) => {
      if (!uid) return;
      const userText = turn.userText.trim();
      const assistantText = turn.assistantText.trim();
      if (!userText && !assistantText) return;

      // Serialize Firestore writes so rapid voice turns never race to create duplicate chats
      liveSaveChainRef.current = liveSaveChainRef.current
        .then(async () => {
          let convId = activeConversationIdRef.current;
          let count = messagesLengthRef.current;

          if (!convId) {
            const titleSeed = userText || assistantText;
            const created = await createConversation(uid, titleSeed.slice(0, 56));
            convId = created.id;
            activeConversationIdRef.current = convId;
            setActiveConversationId(convId);
            count = 0;
          }

          if (userText) {
            await addMessage(uid, convId, 'user', userText);
            count += 1;
          }
          if (assistantText) {
            await addMessage(uid, convId, 'model', assistantText);
            count += 1;
          }

          messagesLengthRef.current = count;
          const summary = (assistantText || userText).slice(0, 220);
          await updateConversationMeta(convId, {
            summary,
            messageCount: count,
          });

          if (userText) {
            void reconcileTurnMemories({
              userMessage: userText,
              assistantReply: assistantText,
              conversationId: convId,
            });
          }
        })
        .catch(() => {
          // Keep the live voice conversation uninterrupted if persistence temporarily fails
        });
    },
    [uid, reconcileTurnMemories]
  );

  const geminiLive = useGeminiLive({ onTurnComplete: handleLiveTurnComplete });
  const isLiveActive =
    geminiLive.state === 'connecting' ||
    geminiLive.state === 'listening' ||
    geminiLive.state === 'thinking' ||
    geminiLive.state === 'speaking';

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    messagesLengthRef.current = messages.length;
  }, [messages.length]);

  useEffect(() => {
    if (!isLiveActive) return;
    geminiLive.updateLiveContext({
      tone: activeTone,
      userName: profile?.displayName || user?.displayName || undefined,
      memories: activeMemories,
    });
  }, [isLiveActive, activeTone, profile?.displayName, user?.displayName, activeMemories, geminiLive.updateLiveContext]);

  const handleSelectVoice = useCallback(
    (nextVoice: NovaVoiceName) => {
      voicePlayer.setVoice(nextVoice);
      if (isLiveActive) {
        geminiLive.switchVoice(nextVoice, {
          tone: activeTone,
          userName: profile?.displayName || user?.displayName || undefined,
          memories: activeMemories,
        });
      }
    },
    [
      voicePlayer,
      isLiveActive,
      geminiLive,
      activeTone,
      profile?.displayName,
      user?.displayName,
      activeMemories,
    ]
  );

  // Live Firestore subscriptions gated on auth readiness
  useEffect(() => {
    if (!authReady || !uid) {
      setConversations([]);
      setActiveConversationId(null);
      setMessages([]);
      setMemories([]);
      return;
    }

    const unsubConvs = subscribeConversations(
      uid,
      (list) => setConversations(list),
      (err) => setChatError(err.message.includes('quota') ? 'Daily database quota reached.' : 'Could not load conversation history.')
    );

    const unsubMemories = subscribeMemories(
      uid,
      (list) => setMemories(list.filter((m) => !deletedMemoryIdsRef.current.has(m.id))),
      () => {
        // Handled quietly; chat continues even if memory list temporarily fails
      }
    );

    return () => {
      unsubConvs();
      unsubMemories();
    };
  }, [authReady, uid]);

  // Subscribe to messages for the active conversation
  useEffect(() => {
    if (!authReady || !uid || !activeConversationId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeMessages(
      uid,
      activeConversationId,
      (list) => setMessages(list),
      () => setChatError('Could not load messages for this conversation.')
    );
    return () => unsub();
  }, [authReady, uid, activeConversationId]);

  // Keep viewport scrolled to newest message while chatting or streaming
  useEffect(() => {
    if (activeView !== 'chat') return;
    messagesEndRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
  }, [messages.length, streamingContent, optimisticUserMsg, activeView, isStreaming]);

  // Auto-grow composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [composerText]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingContent('');
    setOptimisticUserMsg(null);
    setChatError(null);
    setActiveConversationId(null);
    setActiveView('chat');
    window.setTimeout(() => textareaRef.current?.focus(), 60);
  }, []);

  const handleSelectConversation = useCallback((id: string) => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingContent('');
    setOptimisticUserMsg(null);
    setChatError(null);
    setActiveConversationId(id);
    setActiveView('chat');
  }, []);

  const handleStopStreaming = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const runStreamingTurn = useCallback(
    async (params: {
      conversationId: string;
      history: { role: 'user' | 'model'; content: string }[];
      previousMessageCount: number;
      isFirstTurn: boolean;
      latestUserPrompt: string;
      speakReply?: boolean;
    }) => {
      if (!uid) return;
      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      setStreamingContent('');
      setChatError(null);

      let accumulated = '';
      try {
        const response = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            messages: params.history.slice(-30),
            userName: profile?.displayName || user?.displayName || undefined,
            tone: activeTone,
            memories: activeMemories,
          }),
        });

        if (!response.ok || !response.body) {
          let errMsg = 'NOVA could not reach Gemini right now. Please try again.';
          try {
            const errJson = (await response.json()) as { error?: string };
            if (errJson.error) errMsg = errJson.error;
          } catch {
            // Keep default message
          }
          throw new Error(errMsg);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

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
            setStreamingContent(accumulated);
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

        const finalReply = accumulated.trim();
        if (!finalReply) {
          throw new Error('NOVA did not receive a reply from Gemini. Please try again.');
        }

        const savedModelMsg = await addMessage(uid, params.conversationId, 'model', finalReply);

        if (params.speakReply || voicePlayer.autoSpeak) {
          void voicePlayer.play(savedModelMsg.id, finalReply);
        }

        // On first turn with longer prompts, generate a crisp AI title
        let nextTitle: string | undefined;
        const wordCount = params.latestUserPrompt.trim().split(/\s+/).length;
        if (params.isFirstTurn && wordCount > 5) {
          try {
            const titleRes = await fetch('/api/chat/title', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ firstMessage: params.latestUserPrompt }),
            });
            if (titleRes.ok) {
              const titleJson = (await titleRes.json()) as { title?: string };
              if (titleJson.title) nextTitle = titleJson.title;
            }
          } catch {
            // Keep provisional title
          }
        }

        await updateConversationMeta(params.conversationId, {
          ...(nextTitle ? { title: nextTitle } : {}),
          summary: finalReply.slice(0, 220),
          messageCount: params.previousMessageCount + 1,
        });

        // Automatic persistent memory curation (create new, update outdated, explicit forget)
        if (autoMemoryEnabled) {
          void reconcileTurnMemories({
            userMessage: params.latestUserPrompt,
            assistantReply: finalReply,
            conversationId: params.conversationId,
          });
        }
      } catch (err) {
        if (controller.signal.aborted) {
          if (accumulated.trim() && uid) {
            await addMessage(uid, params.conversationId, 'model', accumulated.trim());
            await updateConversationMeta(params.conversationId, {
              summary: accumulated.trim().slice(0, 220),
              messageCount: params.previousMessageCount + 1,
            });
          }
        } else {
          setChatError(
            err instanceof Error
              ? err.message
              : 'Something went wrong while communicating with Gemini.'
          );
        }
      } finally {
        setIsStreaming(false);
        setStreamingContent('');
        setOptimisticUserMsg(null);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [uid, profile?.displayName, user?.displayName, activeTone, autoMemoryEnabled, activeMemories, voicePlayer, reconcileTurnMemories]
  );

  const handleSend = useCallback(
    async (explicitText?: string, options?: { speakReply?: boolean }) => {
      if (!uid || isStreaming) return;
      const text = (explicitText ?? composerText).trim();
      if (!text) return;

      voicePlayer.stop();
      setComposerText('');
      setChatError(null);
      setActiveView('chat');
      setOptimisticUserMsg(text);

      try {
        let convId = activeConversationId;
        let isFirstTurn = false;
        let priorMessages: { role: 'user' | 'model'; content: string }[] = [];
        let priorCount = messages.length;

        if (!convId) {
          isFirstTurn = true;
          priorCount = 0;
          const created = await createConversation(uid, text.slice(0, 56));
          convId = created.id;
          setActiveConversationId(created.id);
        } else {
          priorMessages = messages.map((m) => ({ role: m.role, content: m.content }));
        }

        await addMessage(uid, convId, 'user', text);
        const afterUserCount = priorCount + 1;
        await updateConversationMeta(convId, {
          summary: text.slice(0, 220),
          messageCount: afterUserCount,
        });

        await runStreamingTurn({
          conversationId: convId,
          history: [...priorMessages, { role: 'user', content: text }],
          previousMessageCount: afterUserCount,
          isFirstTurn,
          latestUserPrompt: text,
          speakReply: options?.speakReply,
        });
      } catch (err) {
        setOptimisticUserMsg(null);
        setChatError(
          err instanceof Error ? err.message : 'Could not send your message. Please try again.'
        );
      }
    },
    [uid, isStreaming, composerText, activeConversationId, messages, runStreamingTurn, voicePlayer]
  );

  const handleStartLiveConversation = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    voicePlayer.stop();
    voiceRecorder.cancelRecording();
    setChatError(null);
    setLiveVoiceOpen(true);

    void geminiLive.startConversation({
      voice: voicePlayer.voice,
      tone: activeTone,
      userName: profile?.displayName || user?.displayName || undefined,
      memories: activeMemories,
      recentHistory: messages.slice(-12).map((m) => ({ role: m.role, content: m.content })),
    });
  }, [
    activeMemories,
    activeTone,
    geminiLive,
    messages,
    profile?.displayName,
    user?.displayName,
    voicePlayer,
    voiceRecorder,
  ]);

  const handleOpenLiveView = useCallback(() => {
    setLiveVoiceOpen(true);
    if (!isLiveActive) {
      handleStartLiveConversation();
    }
  }, [handleStartLiveConversation, isLiveActive]);

  const handleStartComposerMic = useCallback(async () => {
    if (isStreaming) return;
    if (isLiveActive) {
      setLiveVoiceOpen(true);
      return;
    }
    voicePlayer.stop();
    voiceRecorder.clearError();
    await voiceRecorder.startRecording();
  }, [isLiveActive, isStreaming, voicePlayer, voiceRecorder]);

  const handleFinishRecording = useCallback(
    async (mode: 'send' | 'insert') => {
      const transcript = await voiceRecorder.stopAndTranscribe();
      if (!transcript) return;
      if (mode === 'insert') {
        setComposerText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
        window.setTimeout(() => textareaRef.current?.focus(), 60);
      } else {
        await handleSend(transcript, { speakReply: true });
      }
    },
    [voiceRecorder, handleSend]
  );

  const handleRegenerateLast = useCallback(async () => {
    if (!uid || !activeConversationId || isStreaming) return;
    // Find last user message in current conversation
    let lastUserIdx = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx < 0) return;

    const historyUpToUser = messages
      .slice(0, lastUserIdx + 1)
      .map((m) => ({ role: m.role, content: m.content }));

    await runStreamingTurn({
      conversationId: activeConversationId,
      history: historyUpToUser,
      previousMessageCount: messages.length,
      isFirstTurn: false,
      latestUserPrompt: messages[lastUserIdx].content,
    });
  }, [uid, activeConversationId, isStreaming, messages, runStreamingTurn]);

  const handleAskNovaMemories = useCallback(() => {
    setActiveView('chat');
    void handleSend('What do you remember about me?');
  }, [handleSend]);

  const handleConfirmDelete = async () => {
    if (!uid || !pendingDelete) return;
    setDeletingConv(true);
    try {
      const targetId = pendingDelete.id;
      await deleteConversationWithMessages(uid, targetId);
      if (activeConversationId === targetId) {
        setActiveConversationId(null);
        setMessages([]);
      }
      setPendingDelete(null);
    } finally {
      setDeletingConv(false);
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  // Loading gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#050508] flex flex-col items-center justify-center gap-4">
        <NovaAvatar size="lg" className="nova-orb-halo" />
        <p className="text-sm text-slate-400">Preparing NOVA AI...</p>
      </div>
    );
  }

  // Signed-out experience
  if (!user) {
    return (
      <AuthScreen
        signingIn={signingIn}
        error={authError}
        onSignIn={() => void signInWithGoogle()}
        onDismissError={clearAuthError}
      />
    );
  }

  const firstName = (profile?.displayName || user.displayName || 'there').split(' ')[0];
  const lastModelIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'model') return i;
    }
    return -1;
  })();

  const showWelcome =
    activeView === 'chat' && !activeConversationId && messages.length === 0 && !optimisticUserMsg;

  return (
    <div className="h-screen w-full bg-[#050508] text-slate-100 flex overflow-hidden">
      <Sidebar
        open={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        activeView={activeView}
        memoryCount={memories.length}
        profile={profile}
        userEmail={user.email}
        userPhoto={user.photoURL}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={async (id, title) => {
          await renameConversation(id, title);
        }}
        onRequestDeleteConversation={(conv) => setPendingDelete(conv)}
        onSelectView={setActiveView}
        onSignOut={() => void signOutUser()}
      />

      {/* Main workspace column */}
      <div className="flex-1 min-w-0 flex flex-col h-full bg-[#050508]">
        {/* Clean 3-zone top bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-white/8 flex items-center justify-between gap-4 shrink-0 bg-[#050508]/95 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle sidebar"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/6 transition-colors cursor-pointer shrink-0"
            >
              <PanelLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2">
              <span className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {activeView === 'memory'
                  ? 'Memory dashboard'
                  : activeView === 'settings'
                  ? 'Assistant & roadmap'
                  : activeConversation?.title || 'NOVA AI'}
              </span>
              {activeView === 'chat' && activeConversation && (
                <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                  · {messages.length} {messages.length === 1 ? 'message' : 'messages'}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => voicePlayer.setAutoSpeak(!voicePlayer.autoSpeak)}
              aria-pressed={voicePlayer.autoSpeak}
              aria-label={voicePlayer.autoSpeak ? 'Disable automatic spoken replies' : 'Enable automatic spoken replies'}
              title={voicePlayer.autoSpeak ? 'Auto-speak on' : 'Auto-speak off'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                voicePlayer.autoSpeak
                  ? 'bg-blue-500/18 border-blue-400/35 text-blue-200'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8 text-slate-300'
              }`}
            >
              {voicePlayer.autoSpeak ? (
                <Volume2 className="w-3.5 h-3.5 text-blue-300 shrink-0" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span className="hidden sm:inline">{voicePlayer.autoSpeak ? 'Voice on' : 'Voice off'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenLiveView}
              aria-label={isLiveActive ? 'Return to live conversation' : 'Start Conversation'}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isLiveActive
                  ? 'bg-gradient-to-r from-blue-600/25 to-violet-600/25 border-violet-400/45 text-white hover:from-blue-600/35 hover:to-violet-600/35'
                  : 'bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 border-blue-400/25 text-white shadow-[0_4px_20px_rgba(59,130,246,0.22)]'
              }`}
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {isLiveActive
                  ? `Live · ${geminiLive.state === 'speaking' ? 'Speaking' : geminiLive.state === 'thinking' ? 'Thinking' : geminiLive.muted ? 'Muted' : 'Listening'}`
                  : 'Start Conversation'}
              </span>
            </button>
          </div>
        </header>

        {/* Active view body */}
        {activeView === 'memory' ? (
          <MemoryVault
            memories={visibleMemories}
            memoryEnabled={memoryEnabled}
            autoMemoryEnabled={autoMemoryEnabled}
            onToggleMemoryEnabled={(enabled) => savePreferences({ memoryEnabled: enabled })}
            onToggleAutoMemoryEnabled={(enabled) => savePreferences({ autoMemoryEnabled: enabled })}
            onCreateMemory={async (input) => {
              await createMemory(user.uid, { ...input, source: 'manual' });
            }}
            onUpdateMemory={async (id, updates) => {
              await updateMemory(id, { ...updates, source: 'manual' });
            }}
            onDeleteMemory={async (id) => {
              deletedMemoryIdsRef.current.add(id);
              setMemories((prev) => prev.filter((m) => m.id !== id));
              await deleteMemory(id);
            }}
            onAskNovaMemories={handleAskNovaMemories}
          />
        ) : activeView === 'settings' ? (
          <RoadmapSettingsView
            tone={activeTone}
            onChangeTone={(nextTone) => savePreferences({ assistantTone: nextTone })}
            selectedVoice={voicePlayer.voice}
            onSelectVoice={handleSelectVoice}
            autoSpeak={voicePlayer.autoSpeak}
            onToggleAutoSpeak={voicePlayer.setAutoSpeak}
            onPreviewVoice={(v) => {
              const character = getVoiceCharacter(v);
              void voicePlayer.play(`voice_preview_${v}`, character.previewText, v);
            }}
            onStopPreview={voicePlayer.stop}
            playbackStatus={voicePlayer.status}
            activeMessageId={voicePlayer.activeMessageId}
            onOpenVoiceMode={handleOpenLiveView}
          />
        ) : (
          <main className="flex-1 min-h-0 flex flex-col">
            {/* Scrollable message area */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-3xl mx-auto h-full flex flex-col">
                {showWelcome ? (
                  <div className="my-auto py-8 flex flex-col items-center text-center">
                    <div className="relative mb-6">
                      <div
                        aria-hidden="true"
                        className="absolute -inset-4 rounded-full bg-gradient-to-tr from-blue-600/25 to-violet-600/25 blur-2xl"
                      />
                      <NovaAvatar
                        size="xl"
                        className="relative ring-blue-400/25 shadow-[0_0_60px_rgba(59,130,246,0.2)]"
                      />
                    </div>
                    <h1
                      className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white mb-2.5"
                      style={{ textWrap: 'balance' }}
                    >
                      {getGreeting()}, {firstName}.
                    </h1>
                    <p className="text-sm sm:text-base text-slate-400 max-w-md leading-relaxed mb-6">
                      What would you like to work on together? Talk live hands-free or type below—your
                      conversations and saved memories stay private to your account.
                    </p>

                    <button
                      type="button"
                      onClick={handleStartLiveConversation}
                      className="mb-8 inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-semibold text-white shadow-[0_8px_32px_rgba(59,130,246,0.28)] transition-all cursor-pointer whitespace-nowrap"
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      <span>Start Conversation</span>
                    </button>

                    <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                      {STARTER_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void handleSend(prompt)}
                          className="rounded-xl bg-[#10131c] hover:bg-[#151926] border border-white/8 hover:border-blue-400/30 px-4 py-3.5 text-sm text-slate-200 leading-snug transition-colors cursor-pointer text-left"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6 pb-4">
                    {messages.map((msg, idx) => (
                      <MessageBubble
                        key={msg.id}
                        role={msg.role}
                        content={msg.content}
                        createdAtMs={msg.createdAtMs}
                        showRegenerate={idx === lastModelIndex && !isStreaming}
                        onRegenerate={() => void handleRegenerateLast()}
                        voiceStatus={
                          msg.role === 'model' && voicePlayer.activeMessageId === msg.id
                            ? voicePlayer.status
                            : 'idle'
                        }
                        onPlayVoice={
                          msg.role === 'model'
                            ? () => void voicePlayer.play(msg.id, msg.content)
                            : undefined
                        }
                        onPauseVoice={msg.role === 'model' ? voicePlayer.pause : undefined}
                        onStopVoice={msg.role === 'model' ? voicePlayer.stop : undefined}
                      />
                    ))}

                    {/* Show optimistic user message if Firestore snapshot hasn't arrived yet */}
                    {optimisticUserMsg &&
                      !messages.some(
                        (m) => m.role === 'user' && m.content === optimisticUserMsg
                      ) && <MessageBubble role="user" content={optimisticUserMsg} />}

                    {/* Live streaming reply or typing indicator */}
                    {isStreaming && (
                      <MessageBubble role="model" content={streamingContent} streaming />
                    )}

                    {/* Error banner */}
                    {chatError && (
                      <div
                        role="alert"
                        className="flex items-start gap-3 rounded-xl bg-red-500/10 border border-red-400/25 px-4 py-3 text-sm text-red-200"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
                        <span className="flex-1">{chatError}</span>
                        <button
                          type="button"
                          onClick={() => setChatError(null)}
                          aria-label="Dismiss error"
                          className="p-0.5 text-red-300 hover:text-white cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* Subtle automatic memory activity notice */}
                    {memoryNotices.length > 0 && (
                      <div className="space-y-2">
                        {memoryNotices.map((notice) => (
                          <div
                            key={notice.id}
                            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                              notice.kind === 'blocked'
                                ? 'bg-amber-500/10 border-amber-400/25 text-amber-200'
                                : 'bg-[#10131c] border-violet-400/25 text-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Brain className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                              <span className="font-medium shrink-0">{notice.label}</span>
                              {notice.content && (
                                <span className="text-slate-400 truncate">· {notice.content}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {notice.kind !== 'blocked' && (
                                <button
                                  type="button"
                                  onClick={() => setActiveView('memory')}
                                  className="text-blue-300 hover:text-white font-medium cursor-pointer whitespace-nowrap"
                                >
                                  Manage
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setMemoryNotices((prev) => prev.filter((n) => n.id !== notice.id))
                                }
                                aria-label="Dismiss memory notice"
                                className="text-slate-500 hover:text-white cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>
            </div>

            {/* Bottom composer */}
            <div className="px-4 sm:px-6 pb-4 pt-2 shrink-0 bg-gradient-to-t from-[#050508] via-[#050508] to-transparent">
              <div className="max-w-3xl mx-auto space-y-2">
                {/* Inline global voice error banner */}
                {(voiceRecorder.error || voicePlayer.error) && !liveVoiceOpen && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl bg-red-500/10 border border-red-400/25 px-3.5 py-2.5 text-xs text-red-200"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
                    <span className="flex-1">{voiceRecorder.error || voicePlayer.error}</span>
                    <button
                      type="button"
                      onClick={() => {
                        voiceRecorder.clearError();
                        voicePlayer.clearError();
                      }}
                      aria-label="Dismiss voice error"
                      className="text-red-300 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Compact live call bar when Gemini Live session runs in background */}
                {isLiveActive && !liveVoiceOpen && (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-blue-950/60 to-violet-950/60 border border-violet-400/35 px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() => setLiveVoiceOpen(true)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <VoiceWaveform
                        mode={
                          geminiLive.state === 'speaking'
                            ? 'speaking'
                            : geminiLive.state === 'listening' && !geminiLive.muted
                            ? 'listening'
                            : geminiLive.state === 'thinking' || geminiLive.state === 'connecting'
                            ? 'loading'
                            : 'idle'
                        }
                        level={
                          geminiLive.state === 'speaking'
                            ? geminiLive.outputLevel
                            : geminiLive.inputLevel
                        }
                        bars={7}
                        size="sm"
                      />
                      <span className="text-xs sm:text-sm font-medium text-white truncate">
                        {geminiLive.reconnecting
                          ? 'Reconnecting live call...'
                          : geminiLive.state === 'connecting'
                          ? 'Connecting to NOVA Live...'
                          : geminiLive.state === 'speaking'
                          ? 'NOVA is speaking · Tap to open'
                          : geminiLive.state === 'thinking'
                          ? 'NOVA is thinking...'
                          : geminiLive.muted
                          ? 'Live call muted'
                          : 'Live call listening · Tap to open'}
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={geminiLive.toggleMute}
                        aria-label={geminiLive.muted ? 'Unmute microphone' : 'Mute microphone'}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          geminiLive.muted
                            ? 'text-amber-300 bg-amber-500/15 hover:bg-amber-500/25'
                            : 'text-slate-300 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {geminiLive.muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={geminiLive.endConversation}
                        aria-label="End Conversation"
                        className="p-1.5 rounded-lg text-red-300 hover:text-white hover:bg-red-500/25 transition-colors cursor-pointer"
                      >
                        <PhoneOff className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Compact speaking bar while NOVA is speaking or paused */}
                {(voicePlayer.status === 'playing' ||
                  voicePlayer.status === 'paused' ||
                  voicePlayer.status === 'loading') &&
                  !liveVoiceOpen && (
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-[#10131c] border border-blue-400/25 px-3.5 py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <VoiceWaveform
                          mode={
                            voicePlayer.status === 'playing'
                              ? 'speaking'
                              : voicePlayer.status === 'loading'
                              ? 'loading'
                              : 'idle'
                          }
                          bars={7}
                          size="sm"
                        />
                        <span className="text-xs text-slate-200 truncate">
                          {voicePlayer.status === 'loading'
                            ? `Preparing ${getVoiceCharacter(voicePlayer.voice).name}'s voice...`
                            : voicePlayer.status === 'playing'
                            ? `${getVoiceCharacter(voicePlayer.voice).name} is speaking`
                            : 'Spoken reply paused'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {voicePlayer.status === 'playing' ? (
                          <button
                            type="button"
                            onClick={voicePlayer.pause}
                            aria-label="Pause speaking"
                            className="p-1.5 rounded-lg text-blue-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
                          >
                            <Pause className="w-3.5 h-3.5" />
                          </button>
                        ) : voicePlayer.status === 'paused' ? (
                          <button
                            type="button"
                            onClick={() => void voicePlayer.resume()}
                            aria-label="Resume speaking"
                            className="p-1.5 rounded-lg text-violet-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={voicePlayer.stop}
                          aria-label="Stop speaking"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-500/12 transition-colors cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                        </button>
                      </div>
                    </div>
                  )}

                {/* Main composer — switches smoothly between typing and speaking */}
                {voiceRecorder.status === 'recording' ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-[#10131c] border border-blue-400/45 shadow-[0_0_24px_rgba(59,130,246,0.14)] px-3.5 py-2.5">
                    <VoiceWaveform mode="listening" level={voiceRecorder.audioLevel} bars={9} size="md" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-white">Listening...</div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {Math.floor(voiceRecorder.elapsedSeconds / 60)}:
                        {String(voiceRecorder.elapsedSeconds % 60).padStart(2, '0')} · Speak naturally
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={voiceRecorder.cancelRecording}
                      className="px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleFinishRecording('insert')}
                      className="hidden sm:inline-flex px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      To text
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleFinishRecording('send')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </div>
                ) : voiceRecorder.status === 'transcribing' ||
                  voiceRecorder.status === 'requesting' ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-[#10131c] border border-violet-400/35 px-4 py-3">
                    <Loader2 className="w-4 h-4 text-violet-300 animate-spin shrink-0" />
                    <span className="text-sm text-slate-200 flex-1">
                      {voiceRecorder.status === 'requesting'
                        ? 'Opening your microphone...'
                        : 'Converting speech to text...'}
                    </span>
                    <button
                      type="button"
                      onClick={voiceRecorder.cancelRecording}
                      className="text-xs text-slate-400 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex items-end gap-2 rounded-2xl bg-[#10131c] border border-white/10 focus-within:border-blue-500/45 p-2 transition-colors">
                    <button
                      type="button"
                      onClick={() => void handleStartComposerMic()}
                      disabled={isStreaming}
                      aria-label="Speak message"
                      title="Speak instead of typing"
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-300 hover:text-blue-300 hover:bg-blue-500/12 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                    >
                      <Mic className="w-5 h-5" />
                    </button>

                    <textarea
                      ref={textareaRef}
                      value={composerText}
                      onChange={(e) => setComposerText(e.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      rows={1}
                      maxLength={16000}
                      placeholder="Message NOVA or tap the mic to speak..."
                      aria-label="Message NOVA"
                      className="flex-1 min-w-0 bg-transparent py-2.5 px-1 text-[0.95rem] text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none max-h-44 leading-snug"
                    />

                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={handleStopStreaming}
                        aria-label="Stop generating"
                        className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/10 hover:bg-white/18 text-white transition-colors cursor-pointer shrink-0"
                      >
                        <Square className="w-4 h-4 fill-current" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleSend()}
                        disabled={!composerText.trim()}
                        aria-label="Send message"
                        className="w-10 h-10 rounded-xl flex items-center justify-center bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white transition-colors cursor-pointer shrink-0"
                      >
                        <ArrowUp className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                )}

                <div className="px-1 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Enter to send · Tap mic to speak</span>
                  <span className="hidden sm:inline">
                    {memoryEnabled && memories.length > 0
                      ? `${memories.length} ${memories.length === 1 ? 'memory' : 'memories'} active`
                      : `Voice: ${getVoiceCharacter(voicePlayer.voice).name}`}
                  </span>
                </div>
              </div>
            </div>
          </main>
        )}
      </div>

      {/* Real-time full-duplex Gemini Live voice assistant */}
      <LiveVoiceOverlay
        open={liveVoiceOpen}
        state={geminiLive.state}
        muted={geminiLive.muted}
        error={geminiLive.error}
        reconnecting={geminiLive.reconnecting}
        switchingVoice={geminiLive.switchingVoice}
        entries={geminiLive.entries}
        draftUserText={geminiLive.draftUserText}
        draftAssistantText={geminiLive.draftAssistantText}
        inputLevel={geminiLive.inputLevel}
        outputLevel={geminiLive.outputLevel}
        sessionSeconds={geminiLive.sessionSeconds}
        selectedVoice={voicePlayer.voice}
        onSelectVoice={handleSelectVoice}
        onStart={handleStartLiveConversation}
        onEnd={geminiLive.endConversation}
        onToggleMute={geminiLive.toggleMute}
        onMinimize={() => setLiveVoiceOpen(false)}
        onClearError={geminiLive.clearError}
      />

      {/* Delete conversation confirmation modal */}
      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete conversation?"
        description={`This will permanently remove "${pendingDelete?.title ?? ''}" and all of its messages from your private history.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        loading={deletingConv}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <NovaWorkspace />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
