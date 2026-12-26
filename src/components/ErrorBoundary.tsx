import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let message = 'Something went wrong while rendering NOVA AI.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.toLowerCase().includes('quota')) {
          message =
            'Daily database quota reached. Please try again after quota resets at midnight Pacific.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          message =
            'Your session does not have permission to access this private record. Please sign in again.';
        } else {
          message = parsed.error;
        }
      }
    } catch {
      if (error.message && error.message.length < 220) {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('NOVA AI ErrorBoundary caught:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050508] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#10131c] border border-white/10 p-8 text-center">
            <h1 className="font-display text-xl font-semibold text-white mb-2">
              Unable to load workspace
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-medium text-white transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload NOVA AI
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
