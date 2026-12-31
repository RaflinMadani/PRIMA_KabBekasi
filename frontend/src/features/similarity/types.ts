import type { PaginationMeta, ServiceCategory, ServiceLifecycleStatus } from '../services/types';

export type SimilarityCategory =
  | 'duplikat_entri'
  | 'indikasi_copy_paste'
  | 'potensi_irisan_fungsi';

export type SimilarityReviewStatus =
  | 'perlu_ditinjau'
  | 'duplikat_dikonfirmasi'
  | 'irisan_rekomendasi_integrasi'
  | 'beda_fungsi_abaikan';

export interface SimilarityServiceSnapshot {
  id: number;
  name: string;
  acronym: string | null;
  url: string | null;
  description: string;
  opd_name: string;
  category: ServiceCategory;
  lifecycle_status: ServiceLifecycleStatus;
}

export interface SimilarityPair {
  id: number;
  service_a_id: number;
  service_b_id: number;
  service_a: SimilarityServiceSnapshot;
  service_b: SimilarityServiceSnapshot;
  cosine_score: number;
  jaccard_score: number;
  combined_score: number;
  description_cosine: number;
  category: SimilarityCategory;
  shared_keywords: string[];
  same_url: boolean;
  algorithm_version: string;
  review_status: SimilarityReviewStatus;
  review_note: string | null;
  reviewed_by: number | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  computed_at: string;
}

export interface SimilarityCategoryCounts {
  duplikat_entri: number;
  indikasi_copy_paste: number;
  potensi_irisan_fungsi: number;
}

export interface SimilarityReviewCounts {
  perlu_ditinjau: number;
  duplikat_dikonfirmasi: number;
  irisan_rekomendasi_integrasi: number;
  beda_fungsi_abaikan: number;
}

export interface SimilaritySummary {
  total_pairs: number;
  category_counts: SimilarityCategoryCounts;
  review_counts: SimilarityReviewCounts;
  last_computed_at: string | null;
}

export interface SimilarityListMeta extends PaginationMeta {
  summary: SimilaritySummary;
}

export interface SimilarityRunResult {
  services_analyzed: number;
  pairs_detected: number;
  pairs_upserted: number;
  stale_removed: number;
  threshold: number;
  algorithm_version: string;
  category_counts: SimilarityCategoryCounts;
  computed_at: string;
}

export interface SimilarityRunStatus {
  running: boolean;
  started_at: string | null;
  finished_at: string | null;
  last_error?: string | null;
  last_result?: SimilarityRunResult | null;
}

export interface SimilarityPairFilter {
  category?: SimilarityCategory | '';
  review_status?: SimilarityReviewStatus | '';
  search?: string;
  page?: number;
  per_page?: number;
}

export interface SimilarityReviewPayload {
  review_status: SimilarityReviewStatus;
  review_note: string | null;
}

export const SIMILARITY_CATEGORY_LABELS: Record<SimilarityCategory, string> = {
  duplikat_entri: 'Duplikat Entri',
  indikasi_copy_paste: 'Indikasi Copy-Paste',
  potensi_irisan_fungsi: 'Potensi Irisan Fungsi',
};

export const SIMILARITY_REVIEW_LABELS: Record<SimilarityReviewStatus, string> = {
  perlu_ditinjau: 'Perlu Ditinjau',
  duplikat_dikonfirmasi: 'Duplikat Dikonfirmasi',
  irisan_rekomendasi_integrasi: 'Beririsan dapat di Integrasikan',
  beda_fungsi_abaikan: 'Beda Fungsi',
};

export const SIMILARITY_REVIEW_DESCRIPTIONS: Record<SimilarityReviewStatus, string> = {
  perlu_ditinjau: 'Belum diputuskan; tetap masuk antrean tinjauan tim SPBE Diskominfosantik.',
  duplikat_dikonfirmasi: 'Kedua entri terbukti duplikat dan perlu dirapikan/diarsipkan salah satunya.',
  irisan_rekomendasi_integrasi: 'Kedua layanan memiliki fungsi beririsan dan direkomendasikan untuk dikonsolidasikan.',
  beda_fungsi_abaikan: 'Setelah diverifikasi manual, kedua layanan memiliki fungsi berbeda dan bukan duplikat.',
};
