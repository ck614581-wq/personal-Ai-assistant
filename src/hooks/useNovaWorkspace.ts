import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getVoiceCharacter, type NovaVoiceName } from '../lib/voiceCharacters';
import { generateChatTitle, streamChatReply } from '../services/aiService';
import {
  addMessage,
  createConversation,
  deleteConversationWithMessages,
  renameConversation,
  subscribeConversations,
  subscribeMessages,
  updateConversationMeta,
} from '../services/conversationService';
import {
  createMemory,
  deleteMemory,
  requestMemoryReconciliation,
  subscribeMemories,
  updateMemory,
} from '../services/memoryService';
import type {
  AppView,
  AssistantTone,
  ChatMessage,
  Conversation,
  MemoryActivityNotice,
  MemoryCategory,
  PersonalMemory,
} from '../types/nova';
import { useGeminiLive } from './useGeminiLive';
import { useVoicePlayer } from './useVoicePlayer';
import { useVoiceRecorder } from './useVoiceRecorder';

/**
 * Central workspace orchestration hook.
 * Keeps UI components focused strictly on presentation while coordinating
 * AI streaming, Firestore persistence, long-term memory, and live voice.
 */
export function useNovaWorkspace() {
  const { user, profile, authReady, savePreferences, signOutUser } = useAuth();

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

  const dismissMemoryNotice = useCallback((id: string) => {
    setMemoryNotices((prev) => prev.filter((n) => n.id !== id));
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
        const data = await requestMemoryReconciliation({
          userMessage: cleanUser,
          assistantReply: params.assistantReply,
          existingMemories: currentSnapshot,
        });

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
          await updateConversationMeta(convId, {
            summary: (assistantText || userText).slice(0, 220),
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
          // Keep live voice conversation uninterrupted if persistence temporarily fails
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
  }, [
    isLiveActive,
    activeTone,
    profile?.displayName,
    user?.displayName,
    activeMemories,
    geminiLive.updateLiveContext,
  ]);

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

  const handlePreviewVoice = useCallback(
    (v: NovaVoiceName) => {
      const character = getVoiceCharacter(v);
      void voicePlayer.play(`voice_preview_${v}`, character.previewText, v);
    },
    [voicePlayer]
  );

  useEffect(() => {
    if (!authReady || !uid) {
      setConversations([]);
      setActiveConversationId(null);
      setMessages([]);
      setMemories([]);
      return;
    }

    const unsubConvs = subscribeConversations(uid, setConversations, (err) =>
      setChatError(
        err.message.includes('quota')
          ? 'Daily database quota reached.'
          : 'Could not load conversation history.'
      )
    );

    const unsubMemories = subscribeMemories(
      uid,
      (list) => setMemories(list.filter((m) => !deletedMemoryIdsRef.current.has(m.id))),
      () => {
        // Chat continues even if memory list temporarily fails
      }
    );

    return () => {
      unsubConvs();
      unsubMemories();
    };
  }, [authReady, uid]);

  useEffect(() => {
    if (!authReady || !uid || !activeConversationId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeMessages(uid, activeConversationId, setMessages, () =>
      setChatError('Could not load messages for this conversation.')
    );
    return () => unsub();
  }, [authReady, uid, activeConversationId]);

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
        const finalReply = await streamChatReply({
          messages: params.history,
          userName: profile?.displayName || user?.displayName || undefined,
          tone: activeTone,
          memories: activeMemories,
          signal: controller.signal,
          onDelta: (next) => {
            accumulated = next;
            setStreamingContent(next);
          },
        });

        if (!finalReply) {
          throw new Error('NOVA did not receive a reply from Gemini. Please try again.');
        }

        const savedModelMsg = await addMessage(uid, params.conversationId, 'model', finalReply);

        if (params.speakReply || voicePlayer.autoSpeak) {
          void voicePlayer.play(savedModelMsg.id, finalReply);
        }

        let nextTitle: string | undefined;
        const wordCount = params.latestUserPrompt.trim().split(/\s+/).length;
        if (params.isFirstTurn && wordCount > 5) {
          nextTitle = await generateChatTitle(params.latestUserPrompt);
        }

        await updateConversationMeta(params.conversationId, {
          ...(nextTitle ? { title: nextTitle } : {}),
          summary: finalReply.slice(0, 220),
          messageCount: params.previousMessageCount + 1,
        });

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
    [
      uid,
      profile?.displayName,
      user?.displayName,
      activeTone,
      autoMemoryEnabled,
      activeMemories,
      voicePlayer,
      reconcileTurnMemories,
    ]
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
    let lastUserIdx = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx < 0) return;

    await runStreamingTurn({
      conversationId: activeConversationId,
      history: messages.slice(0, lastUserIdx + 1).map((m) => ({ role: m.role, content: m.content })),
      previousMessageCount: messages.length,
      isFirstTurn: false,
      latestUserPrompt: messages[lastUserIdx].content,
    });
  }, [uid, activeConversationId, isStreaming, messages, runStreamingTurn]);

  const handleAskNovaMemories = useCallback(() => {
    setActiveView('chat');
    void handleSend('What do you remember about me?');
  }, [handleSend]);

  const handleRenameConversation = useCallback(async (id: string, title: string) => {
    await renameConversation(id, title);
  }, []);

  const handleConfirmDelete = useCallback(async () => {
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
  }, [uid, pendingDelete, activeConversationId]);

  const handleCreateMemory = useCallback(
    async (input: { category: MemoryCategory; content: string; pinned?: boolean }) => {
      if (!uid) return;
      await createMemory(uid, { ...input, source: 'manual' });
    },
    [uid]
  );

  const handleUpdateMemory = useCallback(
    async (id: string, updates: { category?: MemoryCategory; content?: string; pinned?: boolean }) => {
      await updateMemory(id, { ...updates, source: 'manual' });
    },
    []
  );

  const handleDeleteMemory = useCallback(async (id: string) => {
    deletedMemoryIdsRef.current.add(id);
    setMemories((prev) => prev.filter((m) => m.id !== id));
    await deleteMemory(id);
  }, []);

  return {
    user,
    profile,
    authReady,
    savePreferences,
    signOutUser,
    sidebarOpen,
    setSidebarOpen,
    activeView,
    setActiveView,
    conversations,
    activeConversationId,
    activeConversation,
    messages,
    memories,
    visibleMemories,
    memoryEnabled,
    autoMemoryEnabled,
    activeTone,
    composerText,
    setComposerText,
    isStreaming,
    streamingContent,
    optimisticUserMsg,
    chatError,
    setChatError,
    memoryNotices,
    dismissMemoryNotice,
    liveVoiceOpen,
    setLiveVoiceOpen,
    pendingDelete,
    setPendingDelete,
    deletingConv,
    textareaRef,
    voicePlayer,
    voiceRecorder,
    geminiLive,
    isLiveActive,
    handleNewChat,
    handleSelectConversation,
    handleStopStreaming,
    handleSend,
    handleStartLiveConversation,
    handleOpenLiveView,
    handleStartComposerMic,
    handleFinishRecording,
    handleRegenerateLast,
    handleAskNovaMemories,
    handleRenameConversation,
    handleConfirmDelete,
    handleSelectVoice,
    handlePreviewVoice,
    handleCreateMemory,
    handleUpdateMemory,
    handleDeleteMemory,
  };
}
