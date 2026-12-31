import { useCallback, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import ErrorBoundary from '../ui/ErrorBoundary';
import Header from './Header';
import Sidebar from './Sidebar';

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();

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
        <main
          id="main-content"
          tabIndex={-1}
          className="relative flex-1 overflow-y-auto overscroll-y-contain p-4 outline-none sm:p-6 lg:px-8 lg:py-7 print:overflow-visible print:bg-white print:p-0"
        >
          <ErrorBoundary variant="page" resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
