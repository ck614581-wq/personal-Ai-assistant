import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, Loader2, Pause, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { NovaAvatar } from './NovaAvatar';
import { VoiceWaveform } from './VoiceWaveform';
import type { PlaybackStatus } from '../hooks/useVoicePlayer';

interface MessageBubbleProps {
  role: 'user' | 'model';
  content: string;
  createdAtMs?: number;
  streaming?: boolean;
  onRegenerate?: () => void;
  showRegenerate?: boolean;
  voiceStatus?: PlaybackStatus;
  onPlayVoice?: () => void;
  onPauseVoice?: () => void;
  onStopVoice?: () => void;
}

function formatTime(ms?: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function CodeBlock({ children, className }: { children?: ReactNode; className?: string }) {
  const [copied, setCopied] = useState(false);
  const codeText = String(children ?? '').replace(/\n$/, '');
  const match = /language-(\w+)/.exec(className || '');
  const language = match ? match[1] : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure silently
    }
  };

  if (!language && !codeText.includes('\n')) {
    return (
      <code className="px-1.5 py-0.5 rounded-md bg-white/[0.08] text-blue-200 text-[0.85em]">
        {children}
      </code>
    );
  }

  return (
    <div className="my-3 rounded-xl overflow-hidden bg-[#07090f] border border-white/10">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/8 bg-white/[0.02]">
        <span className="text-xs text-slate-400 font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-blue-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs sm:text-sm leading-relaxed text-slate-200 font-mono">
        <code>{codeText}</code>
      </pre>
    </div>
  );
}

export function MessageBubble({
  role,
  content,
  createdAtMs,
  streaming = false,
  onRegenerate,
  showRegenerate = false,
  voiceStatus = 'idle',
  onPlayVoice,
  onPauseVoice,
  onStopVoice,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  if (role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[75%]">
          <div className="rounded-2xl rounded-br-md px-4 py-3 bg-gradient-to-br from-blue-600/28 to-violet-600/26 border border-blue-400/22 text-slate-50 text-[0.95rem] leading-relaxed whitespace-pre-wrap break-words">
            {content}
          </div>
          {createdAtMs && (
            <div className="mt-1.5 pr-1 text-right text-xs text-slate-500 tabular-nums">
              {formatTime(createdAtMs)}
            </div>
          )}
        </div>
      </div>
    );
  }

  const isSpeaking = voiceStatus === 'playing';
  const isPaused = voiceStatus === 'paused';
  const isVoiceLoading = voiceStatus === 'loading';
  const isVoiceActive = isSpeaking || isPaused || isVoiceLoading;

  return (
    <div className="flex items-start gap-3 sm:gap-3.5 group">
      <div className="relative mt-0.5 shrink-0">
        {isSpeaking && (
          <div
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-full bg-gradient-to-tr from-blue-500/40 to-violet-500/40 blur-md nova-orb-halo"
          />
        )}
        <NovaAvatar
          size="sm"
          className={`relative z-10 transition-shadow ${
            isSpeaking ? 'ring-blue-400/60 shadow-[0_0_24px_rgba(99,102,241,0.45)]' : ''
          }`}
        />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-display text-xs font-semibold text-slate-200">NOVA</span>
          {createdAtMs && !streaming && (
            <>
              <span aria-hidden="true" className="text-slate-600 text-xs">
                ·
              </span>
              <span className="text-xs text-slate-500 tabular-nums">{formatTime(createdAtMs)}</span>
            </>
          )}
          {isVoiceLoading && (
            <>
              <span aria-hidden="true" className="text-slate-600 text-xs">
                ·
              </span>
              <span className="text-xs text-blue-300">Preparing voice...</span>
            </>
          )}
          {isSpeaking && (
            <>
              <span aria-hidden="true" className="text-slate-600 text-xs">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-blue-300">
                <VoiceWaveform mode="speaking" bars={5} size="sm" />
                <span>Speaking</span>
              </span>
            </>
          )}
          {isPaused && (
            <>
              <span aria-hidden="true" className="text-slate-600 text-xs">
                ·
              </span>
              <span className="text-xs text-violet-300">Paused</span>
            </>
          )}
        </div>

        <div
          className={`rounded-2xl rounded-tl-md px-4 py-3.5 bg-[#10131c] border transition-colors text-slate-100 ${
            isSpeaking
              ? 'border-blue-400/45 shadow-[0_0_28px_rgba(59,130,246,0.12)]'
              : isPaused
              ? 'border-violet-400/30'
              : 'border-white/8'
          }`}
        >
          {content ? (
            <div className="nova-prose break-words">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code({ className, children }) {
                    return <CodeBlock className={className}>{children}</CodeBlock>;
                  },
                  pre({ children }) {
                    return <>{children}</>;
                  },
                  a({ href, children }) {
                    return (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {children}
                      </a>
                    );
                  },
                }}
              >
                {content}
              </ReactMarkdown>
              {streaming && (
                <span
                  aria-hidden="true"
                  className="inline-block w-1.5 h-4 ml-1 align-middle bg-gradient-to-b from-blue-400 to-violet-400 rounded-sm"
                />
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 py-1" aria-label="NOVA is thinking">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400 nova-typing-dot" />
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 nova-typing-dot" />
              <span className="w-1.5 h-1.5 rounded-full bg-violet-400 nova-typing-dot" />
            </div>
          )}
        </div>

        {!streaming && content && (
          <div
            className={`mt-1.5 flex flex-wrap items-center gap-3 pl-1 transition-opacity ${
              isVoiceActive
                ? 'opacity-100'
                : 'opacity-100 sm:opacity-70 sm:group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            {/* Voice playback controls: Play / Pause / Stop */}
            {onPlayVoice && (
              <div className="inline-flex items-center gap-2">
                {isSpeaking ? (
                  <button
                    type="button"
                    onClick={onPauseVoice}
                    aria-label="Pause spoken answer"
                    className="inline-flex items-center gap-1 text-xs text-blue-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </button>
                ) : isPaused ? (
                  <button
                    type="button"
                    onClick={onPlayVoice}
                    aria-label="Resume spoken answer"
                    className="inline-flex items-center gap-1 text-xs text-violet-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Resume</span>
                  </button>
                ) : isVoiceLoading ? (
                  <span className="inline-flex items-center gap-1 text-xs text-blue-300 whitespace-nowrap shrink-0">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading audio</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onPlayVoice}
                    aria-label="Play spoken answer"
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-blue-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Listen</span>
                  </button>
                )}

                {isVoiceActive && onStopVoice && (
                  <button
                    type="button"
                    onClick={onStopVoice}
                    aria-label="Stop spoken answer"
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleCopyMessage}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-blue-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            {showRegenerate && onRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Regenerate</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
