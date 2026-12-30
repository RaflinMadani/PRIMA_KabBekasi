import { CheckCircle2, ClipboardEdit, ExternalLink, Link2, Tag, Ticket } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateTimeWIB } from '../../../lib/format-date';
import { toSafeExternalUrl } from '../../../lib/safe-url';
import { LIFECYCLE_LABELS } from '../../services/types';
import {
  SIMILARITY_CATEGORY_LABELS,
  SIMILARITY_REVIEW_LABELS,
  type SimilarityCategory,
  type SimilarityPair,
  type SimilarityReviewStatus,
  type SimilarityServiceSnapshot,
} from '../types';

export function formatSimilarityPct(score: number) {
  return `${(score * 100).toFixed(1)}%`;
}

const CATEGORY_BADGE: Record<SimilarityCategory, string> = {
  duplikat_entri: 'bg-status-down-bg text-status-down ring-status-down-border',
  indikasi_copy_paste: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  potensi_irisan_fungsi: 'bg-brand-soft text-brand-ink ring-brand-border',
};

const REVIEW_BADGE: Record<SimilarityReviewStatus, string> = {
  perlu_ditinjau: 'bg-surface-subtle text-ink-muted ring-line',
  duplikat_dikonfirmasi: 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border',
  irisan_rekomendasi_integrasi: 'bg-brand-soft text-brand-ink ring-brand-border',
  beda_fungsi_abaikan: 'bg-status-up-bg text-status-up ring-status-up-border',
};

function ServiceColumn({
  sideLabel,
  svc,
}: {
  sideLabel: 'Layanan A' | 'Layanan B';
  svc: SimilarityServiceSnapshot;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-line bg-surface-subtle/65 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {sideLabel}
          </span>
          <h2 className="flex flex-wrap items-center gap-1.5 font-display text-sm font-bold text-ink">
            <Link
              to={`/services/${svc.id}`}
              className="transition-colors duration-150 hover:text-brand-ink hover:underline"
            >
              {svc.name}
            </Link>
            {svc.acronym && (
              <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted ring-1 ring-inset ring-line">
                {svc.acronym}
              </span>
            )}
          </h2>
        </div>
        <span className="shrink-0 rounded-md bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-muted ring-1 ring-inset ring-line">
          {LIFECYCLE_LABELS[svc.lifecycle_status]}
        </span>
      </div>

      <p className="mt-1 text-xs font-medium text-ink-muted">{svc.opd_name}</p>

      {svc.url ? (
        <div className="mt-1.5 min-w-0">
          {(() => {
            const safeUrl = toSafeExternalUrl(svc.url);
            return safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-brand-ink hover:text-brand-hover hover:underline"
              >
                <span className="truncate">{svc.url}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            ) : (
              <span className="inline-flex max-w-full truncate font-mono text-xs text-ink-muted">
                {svc.url}
              </span>
            );
          })()}
        </div>
      ) : (
        <p className="mt-1.5 text-xs italic text-ink-muted">Tanpa URL</p>
      )}

      <p className="mt-3 flex-1 border-t border-line pt-3 text-xs leading-relaxed text-ink">
        {svc.description.trim() !== '' ? (
          svc.description
        ) : (
          <span className="italic text-ink-muted">Deskripsi kosong</span>
        )}
      </p>
    </div>
  );
}

interface SimilarityPairCardProps {
  pair: SimilarityPair;
  isAdmin: boolean;
  canCreateTicket: boolean;
  onCreateTicket: (pair: SimilarityPair) => void;
  onReview: (pair: SimilarityPair) => void;
}

export default function SimilarityPairCard({
  pair,
  isAdmin,
  canCreateTicket,
  onCreateTicket,
  onReview,
}: SimilarityPairCardProps) {
  return (
    <article className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-subtle/80 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${CATEGORY_BADGE[pair.category]}`}
          >
            {SIMILARITY_CATEGORY_LABELS[pair.category]}
          </span>
          {pair.same_url && (
            <span className="inline-flex items-center gap-1 rounded-md bg-status-down px-2 py-0.5 text-[11px] font-semibold text-white">
              <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              URL Identik
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${REVIEW_BADGE[pair.review_status]}`}
          >
            {pair.review_status !== 'perlu_ditinjau' && (
              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            {SIMILARITY_REVIEW_LABELS[pair.review_status]}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md bg-sidebar px-2.5 py-1 font-mono font-bold tabular-nums text-sidebar-ink-active">
            Kemiripan {formatSimilarityPct(pair.combined_score)}
          </span>
          {pair.description_cosine >= 0.85 && (
            <span className="rounded-md bg-status-warn-bg px-2.5 py-1 font-mono font-semibold tabular-nums text-status-warn ring-1 ring-inset ring-status-warn-border">
              Deskripsi {formatSimilarityPct(pair.description_cosine)}
            </span>
          )}
        </div>
      </div>

      <div className="p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <ServiceColumn sideLabel="Layanan A" svc={pair.service_a} />
          <ServiceColumn sideLabel="Layanan B" svc={pair.service_b} />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted">
            <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Kata kunci beririsan:
          </span>
          {pair.shared_keywords.length > 0 ? (
            pair.shared_keywords.map((kw) => (
              <span
                key={kw}
                className="rounded-md bg-brand-soft px-2 py-0.5 font-mono text-xs font-medium text-brand-ink ring-1 ring-inset ring-brand-border"
              >
                {kw}
              </span>
            ))
          ) : (
            <span className="text-xs italic text-ink-muted">
              Terdeteksi melalui kesamaan URL (tidak ada irisan kata kunci teks)
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle/50 px-5 py-3.5">
        <div className="min-w-0 flex-1 text-xs text-ink-muted">
          {pair.review_note ? (
            <p>
              <span className="font-semibold text-ink">Catatan tinjauan:</span> {pair.review_note}
            </p>
          ) : (
            <p className="italic text-ink-muted">Belum ada catatan tinjauan.</p>
          )}
          {pair.reviewed_at && (
            <p className="mt-0.5 text-[11px] text-ink-muted">
              Ditinjau oleh{' '}
              <span className="font-semibold text-ink">{pair.reviewed_by_name ?? 'Admin'}</span> pada{' '}
              <span className="font-mono tabular-nums">{formatDateTimeWIB(pair.reviewed_at)}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pair.review_status !== 'beda_fungsi_abaikan' && canCreateTicket && (
            <button
              type="button"
              onClick={() => onCreateTicket(pair)}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-status-warn-border bg-status-warn-bg px-3 py-1.5 text-xs font-semibold text-status-warn transition-opacity duration-150 hover:opacity-90 sm:min-h-9"
            >
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              Buat Tiket
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => onReview(pair)}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink transition-colors duration-150 hover:border-brand sm:min-h-9"
            >
              <ClipboardEdit className="h-3.5 w-3.5" aria-hidden="true" />
              {pair.review_status === 'perlu_ditinjau' ? 'Tinjau Keputusan' : 'Ubah Keputusan'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
