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
  description: 'Ringkasan status sistem PRIMA',
  icon: LayoutDashboard,
};

export const catalogNavItem: NavItem = {
  path: '/services',
  label: 'Katalog Layanan',
  description: 'Inventaris layanan digital Pemdigi & internal lintas OPD Kabupaten Bekasi.',
  icon: Database,
};

/** Empat pilar PRIMA. Urutan di sini menentukan urutan menu sidebar. */
export const pillarNavItems: NavItem[] = [
  {
    path: '/monitoring',
    label: 'External Health Check',
    description: 'Status HTTP, latensi, masa aktif SSL, dan deteksi dini anomali konten layanan publik.',
    icon: Activity,
  },
  {
    path: '/data-hygiene',
    label: 'Data Hygiene Audit',
    description: 'Deteksi entri duplikat, URL mati/kosong, PIC kosong, dan metadata yang tidak sesuai.',
    icon: ClipboardCheck,
  },
  {
    path: '/rasionalisasi',
    label: 'Rasionalisasi SPBE',
    description: 'Penyaring kemiripan fungsi (TF-IDF, Cosine & Jaccard) dengan alur review manusia.',
    icon: GitCompareArrows,
  },
  {
    path: '/tiket',
    label: 'Tiket & Eskalasi',
    description: 'Alur Open → In Progress → Resolved → Closed, eskalasi PIC OPD & BEKASIKAB-CSIRT.',
    icon: Ticket,
  },
];

export const allNavItems: NavItem[] = [dashboardNavItem, catalogNavItem, ...pillarNavItems];
