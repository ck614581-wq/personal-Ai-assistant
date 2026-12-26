import { Phone } from 'lucide-react';
import { NovaAvatar } from '../NovaAvatar';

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

interface ChatWelcomeProps {
  firstName: string;
  onStartLiveConversation: () => void;
  onSelectPrompt: (prompt: string) => void;
}

export function ChatWelcome({
  firstName,
  onStartLiveConversation,
  onSelectPrompt,
}: ChatWelcomeProps) {
  return (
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
        onClick={onStartLiveConversation}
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
            onClick={() => onSelectPrompt(prompt)}
            className="rounded-xl bg-[#10131c] hover:bg-[#151926] border border-white/8 hover:border-blue-400/30 px-4 py-3.5 text-sm text-slate-200 leading-snug transition-colors cursor-pointer text-left"
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
