import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('FrameRead view error:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="flex min-h-[100dvh] flex-col items-center justify-center bg-paper-bg px-6 text-center text-paper-ink"
        >
          <h1 className="font-serif text-2xl font-medium">
            {this.props.fallbackTitle ?? 'Something went wrong'}
          </h1>
          <p className="mt-2 max-w-[52ch] text-sm leading-relaxed text-paper-muted">
            {this.state.error.message || 'This view ran into an unexpected error.'}
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-paper-accent px-6 text-sm font-semibold text-paper-accentInk transition hover:opacity-90"
          >
            Return to Library
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
