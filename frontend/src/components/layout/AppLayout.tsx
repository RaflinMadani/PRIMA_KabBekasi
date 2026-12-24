import { useState } from 'react';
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
  const { pathname } = useLocation();
  const active = findActiveItem(pathname);

  return (
    <div className="relative flex h-screen overflow-hidden print:block print:h-auto print:overflow-visible">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        <Header
          title={active?.label ?? 'Halaman tidak ditemukan'}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
        />
        <main className="relative flex-1 overflow-y-auto overscroll-y-contain p-4 sm:p-6 lg:p-8 print:overflow-visible print:p-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
