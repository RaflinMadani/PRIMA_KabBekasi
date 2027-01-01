import { Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useHealth } from '../../features/health/useHealth';
import ErrorBoundary from '../ui/ErrorBoundary';
import Header from './Header';
import Sidebar from './Sidebar';

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const { isServerOffline, isChecking, refetch } = useHealth();

  const closeSidebar = useCallback((restoreFocus = false) => {
    setSidebarOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        menuButtonRef.current?.focus();
      });
    }
  }, []);

  return (
    <div className="relative flex h-dvh overflow-hidden bg-canvas text-ink print:block print:h-auto print:overflow-visible print:bg-white">
      <a href="#main-content" className="skip-link print:hidden">
        Langsung ke konten utama
      </a>

      <Sidebar open={sidebarOpen} onClose={closeSidebar} />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        <Header
          sidebarOpen={sidebarOpen}
          menuButtonRef={menuButtonRef}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
        />
        {isServerOffline && (
          <div
            role="alert"
            className="border-b border-status-down-border bg-status-down-bg px-4 py-3 text-status-down sm:px-6 lg:px-8 print:hidden"
          >
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5 text-sm font-medium">
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  Koneksi ke server terputus. Halaman dan aksi data dinonaktifkan sementara hingga
                  server kembali terhubung.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refetch()}
                disabled={isChecking}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-status-down-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-status-down transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isChecking ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isChecking ? 'Menghubungkan...' : 'Coba Hubungkan Ulang'}
              </button>
            </div>
          </div>
        )}
        <main
          id="main-content"
          tabIndex={-1}
          className="relative flex-1 overflow-y-auto overscroll-y-contain p-4 outline-none sm:p-6 lg:px-8 lg:py-7 print:overflow-visible print:bg-white print:p-0"
        >
          <div
            aria-disabled={isServerOffline || undefined}
            inert={isServerOffline}
            className={
              isServerOffline
                ? 'pointer-events-none select-none opacity-60 transition-opacity duration-150'
                : 'transition-opacity duration-150'
            }
          >
            <ErrorBoundary variant="page" resetKey={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}
