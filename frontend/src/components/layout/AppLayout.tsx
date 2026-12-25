import { useCallback, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { allNavItems } from '../../config/navigation';
import Header from './Header';
import Sidebar from './Sidebar';

function findActiveItem(pathname: string) {
  const exact = allNavItems.find((item) => item.path === pathname);
  if (exact) return exact;
  if (/^\/services\/\d+$/.test(pathname)) {
    return { label: 'Detail Layanan' };
  }
  if (/^\/tickets\/\d+$/.test(pathname)) {
    return { label: 'Detail Tiket' };
  }
  return undefined;
}

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const active = findActiveItem(pathname);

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
          title={active?.label ?? 'Halaman tidak ditemukan'}
          sidebarOpen={sidebarOpen}
          menuButtonRef={menuButtonRef}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className="relative flex-1 overflow-y-auto overscroll-y-contain p-4 outline-none sm:p-6 lg:px-8 lg:py-7 print:overflow-visible print:bg-white print:p-0"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
