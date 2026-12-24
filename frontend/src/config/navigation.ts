import {
  Activity,
  ClipboardCheck,
  Database,
  GitCompareArrows,
  LayoutDashboard,
  Ticket,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

export const dashboardNavItem: NavItem = {
  path: '/',
  label: 'Dashboard',
  description: 'Ringkasan kesehatan dan tata kelola layanan digital.',
  icon: LayoutDashboard,
};

export const catalogNavItem: NavItem = {
  path: '/services',
  label: 'Katalog Layanan',
  description: 'Daftar layanan digital lintas OPD Kabupaten Bekasi.',
  icon: Database,
};

/** Menu modul utama PRIMA. Urutan di sini menentukan urutan menu sidebar. */
export const pillarNavItems: NavItem[] = [
  {
    path: '/monitoring',
    label: 'Pemantauan Layanan',
    description: 'Pantau ketersediaan, latensi, masa aktif SSL, dan anomali konten.',
    icon: Activity,
  },
  {
    path: '/hygiene',
    label: 'Audit Kebersihan Data',
    description: 'Temukan URL bermasalah, data duplikat, kontak PIC kosong, dan metadata tidak sesuai.',
    icon: ClipboardCheck,
  },
  {
    path: '/similarity',
    label: 'Kemiripan & Rasionalisasi',
    description: 'Bandingkan layanan dengan fungsi serupa untuk tinjauan konsolidasi.',
    icon: GitCompareArrows,
  },
  {
    path: '/tickets',
    label: 'Tiket & Eskalasi',
    description: 'Kelola tindak lanjut insiden dan eskalasi ke PIC OPD atau CSIRT.',
    icon: Ticket,
  },
];

export const allNavItems: NavItem[] = [dashboardNavItem, catalogNavItem, ...pillarNavItems];
