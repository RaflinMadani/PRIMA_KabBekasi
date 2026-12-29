import { Download, Loader2, Printer } from 'lucide-react';

export type DashboardExportKind = 'services' | 'similarity' | 'tickets' | 'pdf';

interface DashboardExportToolbarProps {
  canExportSimilarity: boolean;
  exporting: DashboardExportKind | null;
  canExportPdf: boolean;
  onExportCsv: (kind: 'services' | 'similarity' | 'tickets') => void;
  onExportPdf: () => void;
}

export default function DashboardExportToolbar({
  canExportSimilarity,
  exporting,
  canExportPdf,
  onExportCsv,
  onExportPdf,
}: DashboardExportToolbarProps) {
  return (
    <section
      aria-label="Ekspor laporan dan cetak"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 print:hidden"
    >
      <span className="text-xs font-semibold text-ink">Ekspor Laporan</span>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={exporting !== null}
          onClick={() => onExportCsv('services')}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft disabled:opacity-50 sm:min-h-9"
        >
          {exporting === 'services' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Katalog (CSV)
        </button>
        {canExportSimilarity && (
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => onExportCsv('similarity')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft disabled:opacity-50 sm:min-h-9"
          >
            {exporting === 'similarity' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Kemiripan (CSV)
          </button>
        )}
        <button
          type="button"
          disabled={exporting !== null}
          onClick={() => onExportCsv('tickets')}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft disabled:opacity-50 sm:min-h-9"
        >
          {exporting === 'tickets' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Tiket (CSV)
        </button>
        <button
          type="button"
          disabled={exporting !== null || !canExportPdf}
          onClick={onExportPdf}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft disabled:opacity-50 sm:min-h-9"
        >
          {exporting === 'pdf' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Ekspor PDF
        </button>
      </div>
    </section>
  );
}
