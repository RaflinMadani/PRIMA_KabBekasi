import type { HealthCheckStatus } from '../monitoring/types';
import type { ServiceLifecycleStatus } from '../services/types';

export type HygieneIssueType =
  | 'missing_or_invalid_url'
  | 'duplicate_url'
  | 'duplicate_name'
  | 'missing_pic'
  | 'short_or_missing_description'
  | 'dead_url'
  | 'metadata_mismatch';

export type HygieneSeverity = 'high' | 'medium' | 'low';

export interface HygieneIssue {
  id: string;
  service_id: number;
  service_name: string;
  acronym: string | null;
  opd_name: string;
  url: string | null;
  lifecycle_status: ServiceLifecycleStatus;
  last_health_status: HealthCheckStatus | null;
  issue_type: HygieneIssueType;
  severity: HygieneSeverity;
  title: string;
  detail: string;
  related_service_ids: number[];
  service_score: number;
}

export interface HygieneIssueCounts {
  missing_or_invalid_url: number;
  duplicate_url: number;
  duplicate_name: number;
  missing_pic: number;
  short_or_missing_description: number;
  dead_url: number;
  metadata_mismatch: number;
}

export interface OPDHygieneRanking {
  rank: number;
  opd_name: string;
  total_services: number;
  clean_services: number;
  affected_services: number;
  issue_count: number;
  hygiene_score: number;
}

export interface HygieneSummary {
  hygiene_score: number;
  total_services: number;
  clean_services: number;
  affected_services: number;
  total_issues: number;
  issue_counts: HygieneIssueCounts;
  opd_rankings: OPDHygieneRanking[];
  scoped_opd: string | null;
  audited_at: string;
}

export interface HygieneIssueFilter {
  issue_type?: HygieneIssueType | '';
  opd_name?: string;
  search?: string;
  page?: number;
  per_page?: number;
}

export const HYGIENE_ISSUE_LABELS: Record<HygieneIssueType, string> = {
  missing_or_invalid_url: 'URL Kosong / Tidak Valid',
  duplicate_url: 'URL Duplikat',
  duplicate_name: 'Nama Duplikat',
  missing_pic: 'PIC Belum Diisi',
  short_or_missing_description: 'Deskripsi Kosong / Pendek',
  dead_url: 'URL Mati / Error',
  metadata_mismatch: 'Metadata Tidak Sesuai',
};

export const HYGIENE_SEVERITY_LABELS: Record<HygieneSeverity, string> = {
  high: 'Tinggi',
  medium: 'Sedang',
  low: 'Rendah',
};

export const HYGIENE_ISSUE_ORDER: HygieneIssueType[] = [
  'dead_url',
  'missing_or_invalid_url',
  'duplicate_url',
  'duplicate_name',
  'missing_pic',
  'short_or_missing_description',
  'metadata_mismatch',
];
