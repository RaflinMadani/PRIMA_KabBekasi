export type ServiceCategory = 'layanan_publik' | 'administrasi_pemerintahan';
export type ServiceOwnership = 'lokal_pemkab' | 'aplikasi_pusat' | 'non_web';
export type ServiceAccessScope = 'publik' | 'intranet' | 'desktop_mobile';
export type ServiceLifecycleStatus = 'aktif' | 'perlu_evaluasi' | 'kaji_konsolidasi' | 'diarsipkan';
export type ServiceCatalogSource = 'pemdigi' | 'inventaris_internal';

export interface ServiceItem {
  id: number;
  name: string;
  acronym: string | null;
  url: string | null;
  description: string;
  opd_name: string;
  category: ServiceCategory;
  ownership: ServiceOwnership;
  access_scope: ServiceAccessScope;
  lifecycle_status: ServiceLifecycleStatus;
  pic_name: string | null;
  pic_contact: string | null;
  release_year: number | null;
  catalog_source: ServiceCatalogSource;
  monitoring_enabled: boolean;
  last_health_status: string | null;
  last_checked_at: string | null;
  last_latency_ms: number | null;
  last_http_status: number | null;
  last_ssl_days_remaining: number | null;
  last_anomaly_count: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface ServiceListQuery {
  page?: number;
  per_page?: number;
  search?: string;
  category?: string;
  opd?: string;
  lifecycle_status?: string;
  health_status?: string;
  include_archived?: boolean;
}

export interface ServicePayload {
  name: string;
  acronym: string | null;
  url: string | null;
  description: string;
  opd_name: string;
  category: ServiceCategory;
  ownership: ServiceOwnership;
  access_scope: ServiceAccessScope;
  lifecycle_status: ServiceLifecycleStatus;
  pic_name: string | null;
  pic_contact: string | null;
  release_year: number | null;
  catalog_source: ServiceCatalogSource;
  monitoring_enabled: boolean;
}

export interface CSVImportRowError {
  row: number;
  message: string;
}

export interface CSVImportResult {
  total_rows: number;
  imported_count: number;
  failed_count: number;
  errors: CSVImportRowError[];
}

export const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  layanan_publik: 'Layanan Publik',
  administrasi_pemerintahan: 'Administrasi Pemerintahan',
};

export const OWNERSHIP_LABELS: Record<ServiceOwnership, string> = {
  lokal_pemkab: 'Lokal Pemkab',
  aplikasi_pusat: 'Aplikasi Pusat',
  non_web: 'Non-Web',
};

export const ACCESS_SCOPE_LABELS: Record<ServiceAccessScope, string> = {
  publik: 'Publik',
  intranet: 'Intranet',
  desktop_mobile: 'Desktop/Mobile',
};

export const LIFECYCLE_LABELS: Record<ServiceLifecycleStatus, string> = {
  aktif: 'Aktif',
  perlu_evaluasi: 'Perlu Evaluasi',
  kaji_konsolidasi: 'Kaji Konsolidasi',
  diarsipkan: 'Diarsipkan',
};

export const SOURCE_LABELS: Record<ServiceCatalogSource, string> = {
  pemdigi: 'Pemdigi',
  inventaris_internal: 'Inventaris Internal',
};
