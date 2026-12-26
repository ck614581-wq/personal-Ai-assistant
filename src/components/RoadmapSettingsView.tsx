import { useState } from 'react';
import { Check, Loader2, Play, Square } from 'lucide-react';
import { NOVA_CAPABILITIES, type CapabilityStatus } from '../services/capabilities';
import {
  FEMALE_VOICE_CHARACTERS,
  MALE_VOICE_CHARACTERS,
  type NovaVoiceName,
  type VoiceCharacter,
} from '../lib/voiceCharacters';
import type { PlaybackStatus } from '../hooks/useVoicePlayer';
import type { AssistantTone } from '../types/nova';

interface RoadmapSettingsViewProps {
  tone: AssistantTone;
  onChangeTone: (tone: AssistantTone) => Promise<void>;
  selectedVoice: NovaVoiceName;
  onSelectVoice: (voice: NovaVoiceName) => void;
  autoSpeak: boolean;
  onToggleAutoSpeak: (enabled: boolean) => void;
  onPreviewVoice: (voice: NovaVoiceName) => void;
  onStopPreview: () => void;
  playbackStatus: PlaybackStatus;
  activeMessageId: string | null;
  onOpenVoiceMode: () => void;
}

const TONE_OPTIONS: { value: AssistantTone; title: string; description: string }[] = [
  {
    value: 'friendly',
    title: 'Friendly',
    description: 'Warm, encouraging, and naturally conversational for everyday questions.',
  },
  {
    value: 'concise',
    title: 'Concise',
    description: 'Direct, high-signal answers with minimal filler when you want speed.',
  },
  {
    value: 'thoughtful',
    title: 'Thoughtful',
    description: 'Calm, structured depth for complex planning, writing, and analysis.',
  },
];

const STATUS_LABEL: Record<CapabilityStatus, string> = {
  active: 'Active now',
  ready: 'Architecture evaluated',
  planned: 'Planned',
};

interface CharacterCardProps {
  character: VoiceCharacter;
  selected: boolean;
  isPlaying: boolean;
  isLoading: boolean;
  onSelect: () => void;
  onPreview: () => void;
  onStop: () => void;
}

function VoiceCharacterCard({
  character,
  selected,
  isPlaying,
  isLoading,
  onSelect,
  onPreview,
  onStop,
}: CharacterCardProps) {
  return (
    <div
      className={`rounded-2xl p-4 sm:p-5 border transition-colors flex flex-col gap-4 ${
        selected
          ? 'bg-gradient-to-br from-blue-600/18 to-violet-600/16 border-blue-400/45 shadow-[0_8px_28px_rgba(59,130,246,0.12)]'
          : 'bg-[#10131c] border-white/8 hover:border-white/18'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className="flex items-start gap-4 text-left cursor-pointer w-full"
      >
        <img
          src={character.avatar}
          alt={`${character.name} voice avatar`}
          className={`w-16 h-16 rounded-2xl object-cover shrink-0 ring-2 transition-shadow ${
            selected ? `${character.accentRing} shadow-[0_0_24px_rgba(59,130,246,0.28)]` : 'ring-white/10'
          }`}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-base font-semibold text-white">
              {character.name}
            </span>
            {selected && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-300 shrink-0">
                <Check className="w-3.5 h-3.5" />
                <span>Selected</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 leading-relaxed mt-1">{character.description}</p>
        </div>
      </button>

      <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/6">
        <button
          type="button"
          onClick={() => {
            if (isPlaying || isLoading) {
              onStop();
            } else {
              onPreview();
            }
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isPlaying || isLoading
              ? 'bg-blue-500/20 text-blue-200 hover:bg-blue-500/30'
              : 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-200'
          }`}
        >
          {isLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>Loading...</span>
            </>
          ) : isPlaying ? (
            <>
              <Square className="w-3 h-3 fill-current shrink-0" />
              <span>Stop preview</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>Preview Voice</span>
            </>
          )}
        </button>

        {!selected && (
          <button
            type="button"
            onClick={onSelect}
            className="text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Use {character.name}
          </button>
        )}
      </div>
    </div>
  );
}

export function RoadmapSettingsView({
  tone,
  onChangeTone,
  selectedVoice,
  onSelectVoice,
  autoSpeak,
  onToggleAutoSpeak,
  onPreviewVoice,
  onStopPreview,
  playbackStatus,
  activeMessageId,
  onOpenVoiceMode,
}: RoadmapSettingsViewProps) {
  const [savingTone, setSavingTone] = useState<AssistantTone | null>(null);

  const handleSelectTone = async (next: AssistantTone) => {
    if (next === tone) return;
    setSavingTone(next);
    try {
      await onChangeTone(next);
    } finally {
      setSavingTone(null);
    }
  };

  const renderGroup = (heading: string, list: VoiceCharacter[]) => (
    <div className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{heading}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {list.map((char) => {
          const previewId = `voice_preview_${char.geminiVoice}`;
          const isThisPlaying = activeMessageId === previewId && playbackStatus === 'playing';
          const isThisLoading = activeMessageId === previewId && playbackStatus === 'loading';
          return (
            <VoiceCharacterCard
              key={char.id}
              character={char}
              selected={selectedVoice === char.geminiVoice}
              isPlaying={isThisPlaying}
              isLoading={isThisLoading}
              onSelect={() => onSelectVoice(char.geminiVoice)}
              onPreview={() => onPreviewVoice(char.geminiVoice)}
              onStop={onStopPreview}
            />
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-8">
      <div className="max-w-3xl mx-auto space-y-10">
        {/* Tone preference */}
        <section>
          <div className="pb-5 border-b border-white/8 mb-6">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              Assistant preferences
            </h1>
            <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
              Choose how NOVA responds across all your conversations. Changes save automatically to
              your private account.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {TONE_OPTIONS.map((option) => {
              const selected = option.value === tone;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => void handleSelectTone(option.value)}
                  disabled={savingTone !== null}
                  className={`text-left rounded-2xl p-5 border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-gradient-to-br from-blue-600/18 to-violet-600/18 border-blue-400/40'
                      : 'bg-[#10131c] border-white/8 hover:border-white/18'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-display text-sm font-semibold text-white">
                      {option.title}
                    </span>
                    {selected && <Check className="w-4 h-4 text-blue-300 shrink-0" />}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{option.description}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Character voice selection */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-white/8">
            <div>
              <h2 className="font-display text-xl font-semibold text-white tracking-tight">
                Voice selection
              </h2>
              <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
                Choose one of four distinct Gemini voices. Your choice saves across sessions and
                can be switched anytime—even during live calls.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onToggleAutoSpeak(!autoSpeak)}
              aria-pressed={autoSpeak}
              className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-[#10131c] border border-white/10 hover:border-white/20 text-sm text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <span
                className={`w-8 h-4.5 rounded-full relative transition-colors ${
                  autoSpeak ? 'bg-gradient-to-r from-blue-500 to-violet-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                    autoSpeak ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </span>
              <span>{autoSpeak ? 'Auto-speak on' : 'Auto-speak off'}</span>
            </button>
          </div>

          {renderGroup('Male voices', MALE_VOICE_CHARACTERS)}
          {renderGroup('Female voices', FEMALE_VOICE_CHARACTERS)}
        </section>

        {/* Architecture roadmap */}
        <section>
          <div className="pb-5 border-b border-white/8 mb-2">
            <h2 className="font-display text-xl font-semibold text-white tracking-tight">
              Architecture & expansion roadmap
            </h2>
            <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
              NOVA AI now supports continuous full-duplex Gemini Live voice calls alongside instant
              text chat, natural spoken replies, and private long-term memory.
            </p>
          </div>

          <div className="divide-y divide-white/8">
            {NOVA_CAPABILITIES.map((cap) => (
              <div key={cap.id} className="py-5 flex flex-col sm:flex-row sm:items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                    <span>{cap.phase}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        cap.status === 'active'
                          ? 'text-blue-300'
                          : cap.status === 'ready'
                          ? 'text-violet-300'
                          : 'text-slate-500'
                      }
                    >
                      {STATUS_LABEL[cap.status]}
                    </span>
                  </div>
                  <h3 className="font-display text-sm font-semibold text-slate-100">{cap.name}</h3>
                  <p className="text-sm text-slate-400 mt-1 leading-relaxed">{cap.summary}</p>
                  <p className="text-xs text-slate-500 mt-1.5">{cap.architectureNote}</p>
                </div>

                {cap.id === 'voice-live' && (
                  <button
                    type="button"
                    onClick={onOpenVoiceMode}
                    className="self-start px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600/80 to-violet-600/80 hover:from-blue-500 hover:to-violet-500 border border-blue-400/25 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Start live call
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
