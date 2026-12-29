import { useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, Plus, Upload, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { downloadServicesReportCsv } from '../features/reports/api';
import ServicesFilterBar from '../features/services/components/ServicesFilterBar';
import ServicesTable from '../features/services/components/ServicesTable';
import ImportCsvModal from '../features/services/ImportCsvModal';
import {
  useArchiveServiceMutation,
  useCreateServiceMutation,
  useServiceOPDsQuery,
  useServicesQuery,
  useUpdateServiceMutation,
} from '../features/services/queries';
import ServiceFormModal from '../features/services/ServiceFormModal';
import type { ServiceItem, ServicePayload } from '../features/services/types';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { ApiError } from '../lib/api-client';
import { queryKeys } from '../lib/query-keys';

const VALID_HEALTH_STATUS_FILTERS = new Set([
  'up',
  'degraded',
  'down',
  'down_or_error',
  'anomaly',
  'error',
  'skipped',
  'unchecked',
  'ssl_critical',
]);

function parseHealthStatusParam(raw: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  return VALID_HEALTH_STATUS_FILTERS.has(trimmed) ? trimmed : '';
}

export default function ServicesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAdmin = user?.role === 'admin_kominfo';
  const isOperator = user?.role === 'operator_opd';
  const canCreate = isAdmin || isOperator;

  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [category, setCategory] = useState('');
  const [opd, setOpd] = useState('');
  const [lifecycleStatus, setLifecycleStatus] = useState('');
  const [healthStatus, setHealthStatus] = useState(() =>
    parseHealthStatusParam(searchParams.get('health_status')),
  );
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [actionError, setActionError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [archivingId, setArchivingId] = useState<number | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  const healthStatusFromUrl = parseHealthStatusParam(searchParams.get('health_status'));

  useEffect(() => {
    setHealthStatus((prev) => {
      if (prev === healthStatusFromUrl) return prev;
      setPage(1);
      return healthStatusFromUrl;
    });
  }, [healthStatusFromUrl]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const servicesQuery = useServicesQuery({
    page,
    per_page: 15,
    search: debouncedSearch,
    category,
    opd,
    lifecycle_status: lifecycleStatus,
    health_status: healthStatus,
    include_archived: includeArchived,
  });
  const opdsQuery = useServiceOPDsQuery();
  const createMutation = useCreateServiceMutation();
  const updateMutation = useUpdateServiceMutation();
  const archiveMutation = useArchiveServiceMutation();

  const items = servicesQuery.data?.data ?? [];
  const meta = servicesQuery.data?.meta ?? { page: 1, per_page: 20, total: 0, total_pages: 0 };
  const opds = opdsQuery.data ?? [];
  const loading = servicesQuery.isPending;
  const queryError =
    servicesQuery.error instanceof ApiError
      ? servicesQuery.error.message
      : servicesQuery.isError
        ? 'Gagal memuat katalog layanan.'
        : null;
  const error = actionError ?? queryError;

  function canMutate(item: ServiceItem) {
    if (isAdmin) return true;
    if (isOperator && user?.opd_name) {
      return user.opd_name.trim().toLowerCase() === item.opd_name.trim().toLowerCase();
    }
    return false;
  }

  async function handleFormSubmit(payload: ServicePayload) {
    if (formMode === 'create') {
      await createMutation.mutateAsync(payload);
      showToast('Layanan baru berhasil ditambahkan ke katalog.', 'success');
    } else if (editing) {
      await updateMutation.mutateAsync({ id: editing.id, payload });
      showToast(`Layanan "${payload.name}" berhasil diperbarui.`, 'success');
    }
  }

  async function handleArchive(item: ServiceItem) {
    if (!window.confirm(`Arsipkan layanan "${item.name}"? Status akan diubah menjadi Diarsipkan.`)) {
      return;
    }
    setArchivingId(item.id);
    setActionError(null);
    try {
      await archiveMutation.mutateAsync(item.id);
      showToast(`Layanan "${item.name}" berhasil diarsipkan.`, 'success');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Gagal mengarsipkan layanan.');
    } finally {
      setArchivingId(null);
    }
  }

  async function handleExportCSV() {
    setExportingCsv(true);
    setActionError(null);
    try {
      await downloadServicesReportCsv({
        search: debouncedSearch,
        category,
        opd,
        lifecycle_status: lifecycleStatus,
        health_status: healthStatus,
        include_archived: includeArchived,
      });
      showToast('Ekspor CSV katalog layanan selesai.', 'success');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Gagal mengekspor katalog layanan CSV.');
    } finally {
      setExportingCsv(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">
            Katalog Layanan
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Total{' '}
            <span className="font-mono font-semibold tabular-nums text-ink">{meta.total}</span>{' '}
            layanan tercatat dalam katalog.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingCsv}
            onClick={() => void handleExportCSV()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
          >
            {exportingCsv ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            )}
            Ekspor CSV
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setCsvOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line sm:min-h-10"
            >
              <Upload className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Import CSV
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setFormMode('create');
                setEditing(null);
                setFormOpen(true);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover sm:min-h-10"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Layanan
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-status-down-bg px-4 py-3 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <ServicesFilterBar
        searchInput={searchInput}
        opd={opd}
        opds={opds}
        category={category}
        healthStatus={healthStatus}
        lifecycleStatus={lifecycleStatus}
        includeArchived={includeArchived}
        onSearchChange={setSearchInput}
        onOpdChange={(val) => {
          setOpd(val);
          setPage(1);
        }}
        onCategoryChange={(val) => {
          setCategory(val);
          setPage(1);
        }}
        onHealthStatusChange={(rawVal) => {
          const next = parseHealthStatusParam(rawVal);
          setHealthStatus(next);
          setPage(1);
          setSearchParams(
            (prev) => {
              const updated = new URLSearchParams(prev);
              if (next) {
                updated.set('health_status', next);
              } else {
                updated.delete('health_status');
              }
              return updated;
            },
            { replace: true },
          );
        }}
        onLifecycleStatusChange={(val) => {
          setLifecycleStatus(val);
          setPage(1);
        }}
        onIncludeArchivedChange={(checked) => {
          setIncludeArchived(checked);
          setPage(1);
        }}
      />

      <ServicesTable
        items={items}
        meta={meta}
        page={page}
        loading={loading}
        archivingId={archivingId}
        canMutate={canMutate}
        onEdit={(item) => {
          setFormMode('edit');
          setEditing(item);
          setFormOpen(true);
        }}
        onArchive={(item) => void handleArchive(item)}
        onPageChange={setPage}
      />

      <ServiceFormModal
        open={formOpen}
        mode={formMode}
        initialData={editing}
        defaultOPD={isOperator ? (user?.opd_name ?? '') : ''}
        lockOPD={isOperator}
        onClose={() => setFormOpen(false)}
        onSubmit={handleFormSubmit}
      />

      <ImportCsvModal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        onImported={(importedCount) => {
          showToast(`Impor CSV selesai: ${importedCount} layanan berhasil dimuat.`, 'success');
          void Promise.all([
            queryClient.invalidateQueries({ queryKey: queryKeys.services.all }),
            queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
            queryClient.invalidateQueries({ queryKey: queryKeys.hygiene.all }),
          ]);
        }}
      />
    </div>
  );
}
