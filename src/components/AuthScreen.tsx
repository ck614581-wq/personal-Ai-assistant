import { useState } from 'react';
import { AlertCircle, ArrowRight, Brain, Lock, MessageSquare } from 'lucide-react';
import { NovaAvatar } from './NovaAvatar';

const BACKDROP_URL = '/src/assets/images/nova_auth_backdrop_1798035682162.jpg';

interface AuthScreenProps {
  signingIn: boolean;
  error: string | null;
  onSignIn: () => void;
  onDismissError: () => void;
}

export function AuthScreen({ signingIn, error, onSignIn, onDismissError }: AuthScreenProps) {
  const [backdropFailed, setBackdropFailed] = useState(false);

  return (
    <div className="relative min-h-screen w-full bg-[#050508] text-slate-100 overflow-hidden flex flex-col">
      {/* Atmospheric architectural backdrop */}
      {!backdropFailed ? (
        <img
          src={BACKDROP_URL}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-80"
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_80%_40%,rgba(59,130,246,0.16),transparent_55%),radial-gradient(ellipse_at_90%_75%,rgba(139,92,246,0.14),transparent_50%)]"
        />
      )}

      {/* Contrast scrim keeping left editorial column effortlessly legible */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050508] via-[#050508]/88 to-[#050508]/35"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050508] via-transparent to-[#050508]/60"
      />

      {/* Minimal top wordmark */}
      <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 py-6">
        <div className="flex items-center gap-3">
          <NovaAvatar size="sm" />
          <span className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
            NOVA AI
          </span>
        </div>
        <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
          Private personal assistant
        </span>
      </header>

      {/* Main hero sign-in zone */}
      <main className="relative z-10 flex-1 flex items-center px-6 sm:px-10 lg:px-16 pb-16">
        <div className="max-w-xl w-full">
          <div className="mb-8">
            <NovaAvatar size="lg" className="ring-blue-400/25 shadow-[0_0_60px_rgba(59,130,246,0.22)]" />
          </div>

          <h1
            className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-white leading-[1.1] mb-5"
            style={{ textWrap: 'balance' }}
          >
            Your private space to think, plan, and remember.
          </h1>

          <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-lg mb-9">
            Meet NOVA AI—an intelligent personal assistant powered by Gemini that keeps your
            conversations and long-term memories locked solely to your account.
          </p>

          {error && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-3 rounded-xl bg-red-500/10 border border-red-400/25 px-4 py-3 text-sm text-red-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
              <div className="flex-1">{error}</div>
              <button
                type="button"
                onClick={onDismissError}
                className="text-xs text-red-300 hover:text-white underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-12">
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-semibold text-white transition-all shadow-[0_8px_30px_rgba(59,130,246,0.25)] cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>{signingIn ? 'Opening Google sign-in...' : 'Continue with Google'}</span>
              {!signingIn && <ArrowRight className="w-4 h-4 shrink-0" />}
            </button>
          </div>

          {/* Quiet horizontal pillars without card clutter */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-8 border-t border-white/10">
            <div>
              <div className="flex items-center gap-2 text-slate-100 text-sm font-medium mb-1">
                <MessageSquare className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Natural chat</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Fast multi-turn Gemini answers saved to your history.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-slate-100 text-sm font-medium mb-1">
                <Brain className="w-4 h-4 text-violet-400 shrink-0" />
                <span>Memory vault</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Save preferences and goals so NOVA adapts over time.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-slate-100 text-sm font-medium mb-1">
                <Lock className="w-4 h-4 text-blue-300 shrink-0" />
                <span>Private by default</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Protected by Google auth and owner-only database rules.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
