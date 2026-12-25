import {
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

export const navItems: NavItem[] = [
  {
    path: '/',
    label: 'Dashboard',
    description: 'Ringkasan kesehatan dan tata kelola layanan digital.',
    icon: LayoutDashboard,
  },
  {
    path: '/services',
    label: 'Katalog Layanan',
    description: 'Daftar layanan digital lintas OPD Kabupaten Bekasi.',
    icon: Database,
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
