import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  variant?: 'fullscreen' | 'page';
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('[PRIMA ErrorBoundary]', error, info.componentStack);
    }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false });
    window.location.assign('/');
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isFullscreen = this.props.variant === 'fullscreen';
    const wrapperClass = isFullscreen
      ? 'flex min-h-dvh items-center justify-center bg-canvas px-4 py-10 text-ink'
      : 'mx-auto flex min-h-[55dvh] max-w-xl items-center justify-center px-4 py-10';

    return (
      <div className={wrapperClass} role="alert" aria-live="assertive">
        <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-status-down-bg text-status-down ring-1 ring-inset ring-status-down-border">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 font-display text-lg font-bold tracking-tight text-ink">
            Terjadi Kendala pada Tampilan Halaman
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Sebagian komponen mengalami gangguan tak terduga. Muat ulang halaman atau kembali ke
            beranda untuk melanjutkan pekerjaan Anda.
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 active:bg-brand-hover"
            >
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              Muat Ulang Halaman
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 active:bg-line"
            >
              <Home className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }
}
