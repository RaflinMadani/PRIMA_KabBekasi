import {
  CheckCircle2,
  Clock,
  FolderClosed,
  Inbox,
  Search,
  ShieldAlert,
  Ticket,
  X,
} from 'lucide-react';
import type {
  TicketCategory,
  TicketListMeta,
  TicketPriority,
  TicketSource,
  TicketStatus,
} from '../types';

interface TicketsSummaryAndFilterBarProps {
  summary: TicketListMeta['summary'] | undefined;
  isOperator: boolean;
  opds: string[];
  status: TicketStatus | 'active' | '';
  priority: TicketPriority | '';
  category: TicketCategory | '';
  source: TicketSource | '';
  escalatedCSIRT: '' | 'true' | 'false';
  opdName: string;
  searchInput: string;
  hasActiveFilter: boolean;
  onStatusChange: (value: TicketStatus | 'active' | '') => void;
  onPriorityChange: (value: TicketPriority | '') => void;
  onCategoryChange: (value: TicketCategory | '') => void;
  onSourceChange: (value: TicketSource | '') => void;
  onEscalatedCSIRTChange: (value: '' | 'true' | 'false') => void;
  onOpdChange: (value: string) => void;
  onSearchChange: (value: string) => void;
  onResetFilters: () => void;
}

export default function TicketsSummaryAndFilterBar({
  summary,
  isOperator,
  opds,
  status,
  priority,
  category,
  source,
  escalatedCSIRT,
  opdName,
  searchInput,
  hasActiveFilter,
  onStatusChange,
  onPriorityChange,
  onCategoryChange,
  onSourceChange,
  onEscalatedCSIRTChange,
  onOpdChange,
  onSearchChange,
  onResetFilters,
}: TicketsSummaryAndFilterBarProps) {
  return (
    <>
      <section
        aria-label="Ringkasan status tiket"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3 lg:grid-cols-6"
      >
        <button
          type="button"
          aria-pressed={!status && !escalatedCSIRT}
          onClick={onResetFilters}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            !status && !escalatedCSIRT
              ? 'bg-brand-soft/75'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Total Tiket</span>
            <Ticket className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-ink">
            {summary?.total ?? 0}
          </p>
          <p className="mt-1 text-xs tabular-nums text-ink-muted">{summary?.active ?? 0} aktif</p>
        </button>

        <button
          type="button"
          aria-pressed={status === 'open'}
          onClick={() => onStatusChange(status === 'open' ? '' : 'open')}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            status === 'open' ? 'bg-brand-soft' : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Open</span>
            <Inbox className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-brand-ink">
            {summary?.open ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Menunggu respon</p>
        </button>

        <button
          type="button"
          aria-pressed={status === 'in_progress'}
          onClick={() => onStatusChange(status === 'in_progress' ? '' : 'in_progress')}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            status === 'in_progress'
              ? 'bg-status-warn-bg'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">In Progress</span>
            <Clock className="h-4 w-4 shrink-0 text-status-warn" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-status-warn">
            {summary?.in_progress ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Sedang ditangani</p>
        </button>

        <button
          type="button"
          aria-pressed={status === 'resolved'}
          onClick={() => onStatusChange(status === 'resolved' ? '' : 'resolved')}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            status === 'resolved' ? 'bg-status-up-bg' : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Resolved</span>
            <CheckCircle2 className="h-4 w-4 shrink-0 text-status-up" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-status-up">
            {summary?.resolved ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Menunggu verifikasi</p>
        </button>

        <button
          type="button"
          aria-pressed={status === 'closed'}
          onClick={() => onStatusChange(status === 'closed' ? '' : 'closed')}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            status === 'closed' ? 'bg-surface-subtle' : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Closed</span>
            <FolderClosed className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-ink">
            {summary?.closed ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Selesai &amp; ditutup</p>
        </button>

        <button
          type="button"
          aria-pressed={escalatedCSIRT === 'true'}
          onClick={() => onEscalatedCSIRTChange(escalatedCSIRT === 'true' ? '' : 'true')}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            escalatedCSIRT === 'true'
              ? 'bg-status-anomaly-bg'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">CSIRT Aktif</span>
            <ShieldAlert className="h-4 w-4 shrink-0 text-status-anomaly" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-status-anomaly">
            {summary?.escalated_csirt_active ?? 0}
          </p>
          <p className="mt-1 text-xs tabular-nums text-ink-muted">
            Total CSIRT: {summary?.escalated_csirt_total ?? 0}
          </p>
        </button>
      </section>

      <section aria-label="Filter daftar tiket" className="rounded-xl border border-line bg-surface p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Cari tiket"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari kode tiket, judul, layanan, atau OPD..."
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Status Tiket"
              value={status}
              onChange={(e) => onStatusChange(e.target.value as TicketStatus | 'active' | '')}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            >
              <option value="">Semua Status</option>
              <option value="active">Aktif (Open + In Progress)</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Prioritas"
              value={priority}
              onChange={(e) => onPriorityChange(e.target.value as TicketPriority | '')}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            >
              <option value="">Semua Prioritas</option>
              <option value="critical">Kritis</option>
              <option value="high">Tinggi</option>
              <option value="medium">Sedang</option>
              <option value="low">Rendah</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Kategori"
              value={category}
              onChange={(e) => onCategoryChange(e.target.value as TicketCategory | '')}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            >
              <option value="">Semua Kategori</option>
              <option value="downtime">Downtime</option>
              <option value="ssl">Sertifikat SSL</option>
              <option value="content_anomaly">Anomali Konten</option>
              <option value="data_hygiene">Data Hygiene</option>
              <option value="rationalization">Rasionalisasi</option>
              <option value="other">Lainnya</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Eskalasi CSIRT"
              value={escalatedCSIRT}
              onChange={(e) => onEscalatedCSIRTChange(e.target.value as '' | 'true' | 'false')}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            >
              <option value="">Semua Eskalasi</option>
              <option value="true">Eskalasi CSIRT</option>
              <option value="false">Non-CSIRT</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Filter Sumber Temuan"
              value={source}
              onChange={(e) => onSourceChange(e.target.value as TicketSource | '')}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            >
              <option value="">Semua Sumber Temuan</option>
              <option value="health_check">Pemantauan Layanan</option>
              <option value="data_hygiene">Audit Kebersihan Data</option>
              <option value="similarity">Kemiripan Layanan</option>
              <option value="manual">Manual</option>
            </select>
          </div>

          {!isOperator && (
            <div className="md:col-span-5">
              <select
                aria-label="Filter OPD"
                value={opdName}
                onChange={(e) => onOpdChange(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                <option value="">Semua OPD</option>
                {opds.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={`flex items-center justify-end ${isOperator ? 'md:col-span-8' : 'md:col-span-3'}`}>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle sm:min-h-10"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Filter
              </button>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
