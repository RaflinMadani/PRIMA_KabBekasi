import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { allNavItems } from '../../config/navigation';
import Header from './Header';
import Sidebar from './Sidebar';

function findActiveItem(pathname: string) {
  return allNavItems.find((item) => item.path === pathname);
}

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { pathname } = useLocation();
  const active = findActiveItem(pathname);

  return (
    <div className="flex min-h-screen">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          title={active?.label ?? 'Halaman tidak ditemukan'}
          subtitle={active?.description}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
