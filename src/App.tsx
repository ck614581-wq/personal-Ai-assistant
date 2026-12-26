import { useEffect, useRef } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { ChatComposer } from './components/chat/ChatComposer';
import { ChatWelcome } from './components/chat/ChatWelcome';
import { ConfirmModal } from './components/ConfirmModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppHeader } from './components/layout/AppHeader';
import {
  InlineErrorBanner,
  MemoryNoticeList,
  MiniLiveCallBar,
  SpeakingPlaybackBar,
} from './components/layout/StatusBanners';
import { LiveVoiceOverlay } from './components/LiveVoiceOverlay';
import { MemoryVault } from './components/MemoryVault';
import { MessageBubble } from './components/MessageBubble';
import { NovaAvatar } from './components/NovaAvatar';
import { RoadmapSettingsView } from './components/RoadmapSettingsView';
import { Sidebar } from './components/Sidebar';
import { FirebaseProvider, useAuth } from './context/AuthContext';
import { useNovaWorkspace } from './hooks/useNovaWorkspace';

function NovaWorkspaceShell() {
  const { signingIn, authError, clearAuthError, signInWithGoogle } = useAuth();
  const ws = useNovaWorkspace();
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (ws.activeView !== 'chat') return;
    messagesEndRef.current?.scrollIntoView({ behavior: ws.isStreaming ? 'auto' : 'smooth' });
  }, [ws.messages.length, ws.streamingContent, ws.optimisticUserMsg, ws.activeView, ws.isStreaming]);

  if (!ws.authReady) {
    return (
      <div className="min-h-screen bg-[#050508] flex flex-col items-center justify-center gap-4">
        <NovaAvatar size="lg" className="nova-orb-halo" />
        <p className="text-sm text-slate-400">Preparing NOVA AI...</p>
      </div>
    );
  }

  if (!ws.user) {
    return (
      <AuthScreen
        signingIn={signingIn}
        error={authError}
        onSignIn={() => void signInWithGoogle()}
        onDismissError={clearAuthError}
      />
    );
  }

  const firstName = (ws.profile?.displayName || ws.user.displayName || 'there').split(' ')[0];
  const lastModelIndex = (() => {
    for (let i = ws.messages.length - 1; i >= 0; i -= 1) {
      if (ws.messages[i].role === 'model') return i;
    }
    return -1;
  })();

  const showWelcome =
    ws.activeView === 'chat' &&
    !ws.activeConversationId &&
    ws.messages.length === 0 &&
    !ws.optimisticUserMsg;

  return (
    <div className="h-screen w-full bg-[#050508] text-slate-100 flex overflow-hidden">
      <Sidebar
        open={ws.sidebarOpen}
        onCloseMobile={() => ws.setSidebarOpen(false)}
        conversations={ws.conversations}
        activeConversationId={ws.activeConversationId}
        activeView={ws.activeView}
        memoryCount={ws.memories.length}
        profile={ws.profile}
        userEmail={ws.user.email}
        userPhoto={ws.user.photoURL}
        onNewChat={ws.handleNewChat}
        onSelectConversation={ws.handleSelectConversation}
        onRenameConversation={ws.handleRenameConversation}
        onRequestDeleteConversation={(conv) => ws.setPendingDelete(conv)}
        onSelectView={ws.setActiveView}
        onSignOut={() => void ws.signOutUser()}
      />

      <div className="flex-1 min-w-0 flex flex-col h-full bg-[#050508]">
        <AppHeader
          activeView={ws.activeView}
          conversationTitle={ws.activeConversation?.title}
          messageCount={ws.messages.length}
          hasActiveConversation={Boolean(ws.activeConversation)}
          autoSpeak={ws.voicePlayer.autoSpeak}
          isLiveActive={ws.isLiveActive}
          liveState={ws.geminiLive.state}
          liveMuted={ws.geminiLive.muted}
          onToggleSidebar={() => ws.setSidebarOpen((v) => !v)}
          onToggleAutoSpeak={() => ws.voicePlayer.setAutoSpeak(!ws.voicePlayer.autoSpeak)}
          onOpenLive={ws.handleOpenLiveView}
        />

        {ws.activeView === 'memory' ? (
          <MemoryVault
            memories={ws.visibleMemories}
            memoryEnabled={ws.memoryEnabled}
            autoMemoryEnabled={ws.autoMemoryEnabled}
            onToggleMemoryEnabled={(enabled) => ws.savePreferences({ memoryEnabled: enabled })}
            onToggleAutoMemoryEnabled={(enabled) =>
              ws.savePreferences({ autoMemoryEnabled: enabled })
            }
            onCreateMemory={ws.handleCreateMemory}
            onUpdateMemory={ws.handleUpdateMemory}
            onDeleteMemory={ws.handleDeleteMemory}
            onAskNovaMemories={ws.handleAskNovaMemories}
          />
        ) : ws.activeView === 'settings' ? (
          <RoadmapSettingsView
            tone={ws.activeTone}
            onChangeTone={(nextTone) => ws.savePreferences({ assistantTone: nextTone })}
            selectedVoice={ws.voicePlayer.voice}
            onSelectVoice={ws.handleSelectVoice}
            autoSpeak={ws.voicePlayer.autoSpeak}
            onToggleAutoSpeak={ws.voicePlayer.setAutoSpeak}
            onPreviewVoice={ws.handlePreviewVoice}
            onStopPreview={ws.voicePlayer.stop}
            playbackStatus={ws.voicePlayer.status}
            activeMessageId={ws.voicePlayer.activeMessageId}
            onOpenVoiceMode={ws.handleOpenLiveView}
          />
        ) : (
          <main className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-3xl mx-auto h-full flex flex-col">
                {showWelcome ? (
                  <ChatWelcome
                    firstName={firstName}
                    onStartLiveConversation={ws.handleStartLiveConversation}
                    onSelectPrompt={(prompt) => void ws.handleSend(prompt)}
                  />
                ) : (
                  <div className="space-y-6 pb-4">
                    {ws.messages.map((msg, idx) => (
                      <MessageBubble
                        key={msg.id}
                        role={msg.role}
                        content={msg.content}
                        createdAtMs={msg.createdAtMs}
                        showRegenerate={idx === lastModelIndex && !ws.isStreaming}
                        onRegenerate={() => void ws.handleRegenerateLast()}
                        voiceStatus={
                          msg.role === 'model' && ws.voicePlayer.activeMessageId === msg.id
                            ? ws.voicePlayer.status
                            : 'idle'
                        }
                        onPlayVoice={
                          msg.role === 'model'
                            ? () => void ws.voicePlayer.play(msg.id, msg.content)
                            : undefined
                        }
                        onPauseVoice={msg.role === 'model' ? ws.voicePlayer.pause : undefined}
                        onStopVoice={msg.role === 'model' ? ws.voicePlayer.stop : undefined}
                      />
                    ))}

                    {ws.optimisticUserMsg &&
                      !ws.messages.some(
                        (m) => m.role === 'user' && m.content === ws.optimisticUserMsg
                      ) && <MessageBubble role="user" content={ws.optimisticUserMsg} />}

                    {ws.isStreaming && (
                      <MessageBubble role="model" content={ws.streamingContent} streaming />
                    )}

                    {ws.chatError && (
                      <InlineErrorBanner
                        message={ws.chatError}
                        onDismiss={() => ws.setChatError(null)}
                      />
                    )}

                    <MemoryNoticeList
                      notices={ws.memoryNotices}
                      onManage={() => ws.setActiveView('memory')}
                      onDismiss={ws.dismissMemoryNotice}
                    />

                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 sm:px-6 pb-4 pt-2 shrink-0 bg-gradient-to-t from-[#050508] via-[#050508] to-transparent">
              <div className="max-w-3xl mx-auto space-y-2">
                {(ws.voiceRecorder.error || ws.voicePlayer.error) && !ws.liveVoiceOpen && (
                  <InlineErrorBanner
                    message={ws.voiceRecorder.error || ws.voicePlayer.error || ''}
                    label="Dismiss voice error"
                    onDismiss={() => {
                      ws.voiceRecorder.clearError();
                      ws.voicePlayer.clearError();
                    }}
                  />
                )}

                {ws.isLiveActive && !ws.liveVoiceOpen && (
                  <MiniLiveCallBar
                    state={ws.geminiLive.state}
                    muted={ws.geminiLive.muted}
                    reconnecting={ws.geminiLive.reconnecting}
                    inputLevel={ws.geminiLive.inputLevel}
                    outputLevel={ws.geminiLive.outputLevel}
                    onOpen={() => ws.setLiveVoiceOpen(true)}
                    onToggleMute={ws.geminiLive.toggleMute}
                    onEnd={ws.geminiLive.endConversation}
                  />
                )}

                {(ws.voicePlayer.status === 'playing' ||
                  ws.voicePlayer.status === 'paused' ||
                  ws.voicePlayer.status === 'loading') &&
                  !ws.liveVoiceOpen && (
                    <SpeakingPlaybackBar
                      status={ws.voicePlayer.status}
                      voice={ws.voicePlayer.voice}
                      onPause={ws.voicePlayer.pause}
                      onResume={() => void ws.voicePlayer.resume()}
                      onStop={ws.voicePlayer.stop}
                    />
                  )}

                <ChatComposer
                  textareaRef={ws.textareaRef}
                  text={ws.composerText}
                  isStreaming={ws.isStreaming}
                  recordingStatus={ws.voiceRecorder.status}
                  recordingLevel={ws.voiceRecorder.audioLevel}
                  recordingSeconds={ws.voiceRecorder.elapsedSeconds}
                  activeVoice={ws.voicePlayer.voice}
                  memoryEnabled={ws.memoryEnabled}
                  memoryCount={ws.memories.length}
                  onTextChange={ws.setComposerText}
                  onSend={() => void ws.handleSend()}
                  onStopStreaming={ws.handleStopStreaming}
                  onStartMic={() => void ws.handleStartComposerMic()}
                  onCancelRecording={ws.voiceRecorder.cancelRecording}
                  onFinishRecording={(mode) => void ws.handleFinishRecording(mode)}
                />
              </div>
            </div>
          </main>
        )}
      </div>

      <LiveVoiceOverlay
        open={ws.liveVoiceOpen}
        state={ws.geminiLive.state}
        muted={ws.geminiLive.muted}
        error={ws.geminiLive.error}
        reconnecting={ws.geminiLive.reconnecting}
        switchingVoice={ws.geminiLive.switchingVoice}
        entries={ws.geminiLive.entries}
        draftUserText={ws.geminiLive.draftUserText}
        draftAssistantText={ws.geminiLive.draftAssistantText}
        inputLevel={ws.geminiLive.inputLevel}
        outputLevel={ws.geminiLive.outputLevel}
        sessionSeconds={ws.geminiLive.sessionSeconds}
        selectedVoice={ws.voicePlayer.voice}
        onSelectVoice={ws.handleSelectVoice}
        onStart={ws.handleStartLiveConversation}
        onEnd={ws.geminiLive.endConversation}
        onToggleMute={ws.geminiLive.toggleMute}
        onMinimize={() => ws.setLiveVoiceOpen(false)}
        onClearError={ws.geminiLive.clearError}
      />

      <ConfirmModal
        open={Boolean(ws.pendingDelete)}
        title="Delete conversation?"
        description={`This will permanently remove "${ws.pendingDelete?.title ?? ''}" and all of its messages from your private history.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        loading={ws.deletingConv}
        onConfirm={() => void ws.handleConfirmDelete()}
        onCancel={() => ws.setPendingDelete(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <NovaWorkspaceShell />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
