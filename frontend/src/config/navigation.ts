import {
  ClipboardCheck,
  Database,
  GitCompareArrows,
  LayoutDashboard,
  Ticket,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '../features/auth/types';

export interface NavItem {
  path: string;
  label: string;
  description: string;
  icon: LucideIcon;
  allowedRoles?: UserRole[];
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
    allowedRoles: ['admin_kominfo', 'tim_csirt'],
  },
  {
    path: '/tickets',
    label: 'Tiket & Eskalasi',
    description: 'Kelola tindak lanjut insiden dan eskalasi ke PIC OPD atau CSIRT.',
    icon: Ticket,
  },
  {
    path: '/users',
    label: 'Manajemen User',
    description: 'Kelola akun Admin Kominfo, Tim CSIRT, Operator OPD, dan kesiapan SSO.',
    icon: Users,
    allowedRoles: ['admin_kominfo'],
  },
];
