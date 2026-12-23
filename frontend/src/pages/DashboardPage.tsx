import { AlertTriangle, CheckCircle2, Database, Loader2, RefreshCw, Server, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { pillarNavItems } from '../config/navigation';
import { env } from '../config/env';
import { useHealth } from '../features/health/useHealth';

function formatTime(value: Date | string) {
  return new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'medium' });
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-800">{children}</dd>
    </div>
  );
}

function ConnectionCard() {
  const { state, refresh } = useHealth();

  let tone = 'border-slate-200';
  let icon = <Loader2 className="h-6 w-6 animate-spin text-slate-400" />;
  let headline = 'Memeriksa koneksi...';

  if (state.status === 'success' && state.report.status === 'ok') {
    tone = 'border-emerald-200';
    icon = <CheckCircle2 className="h-6 w-6 text-emerald-600" />;
    headline = 'Frontend → Backend Go → PostgreSQL terhubung';
  } else if (state.status === 'success') {
    tone = 'border-amber-200';
    icon = <AlertTriangle className="h-6 w-6 text-amber-500" />;
    headline = 'Terhubung, namun migrasi skema belum lengkap';
  } else if (state.status === 'error') {
    tone = 'border-red-200';
    icon = <XCircle className="h-6 w-6 text-red-600" />;
    headline = 'Koneksi gagal';
  }

  return (
    <section className={`rounded-xl border-2 bg-white p-6 shadow-sm ${tone}`} aria-live="polite">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          {icon}
          <div>
            <h2 className="font-semibold text-slate-900">{headline}</h2>
            <p className="text-xs text-slate-500">
              <code>GET {env.apiBaseUrl}/health</code>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={state.status === 'loading'}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${state.status === 'loading' ? 'animate-spin' : ''}`} aria-hidden="true" />
          Cek ulang
        </button>
      </div>

      {state.status === 'success' && (
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <div>
            <h3 className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Server className="h-4 w-4" /> Backend API
            </h3>
            <dl className="divide-y divide-slate-100">
              <Row label="Status">{state.report.status}</Row>
              <Row label="Pesan">{state.message}</Row>
              <Row label="Versi API">{state.report.version}</Row>
              <Row label="Waktu server">{formatTime(state.report.server_time)}</Row>
            </dl>
          </div>
          <div>
            <h3 className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Database className="h-4 w-4" /> PostgreSQL
            </h3>
            <dl className="divide-y divide-slate-100">
              <Row label="Status">{state.report.database.status}</Row>
              <Row label="Latensi ping">{state.report.database.latency_ms.toFixed(2)} ms</Row>
              <Row label="Versi server">{state.report.database.server_version}</Row>
              <Row label="Skema (6 tabel inti)">
                {state.report.database.schema_ready ? (
                  <span className="text-emerald-700">Lengkap</span>
                ) : (
                  <span className="text-amber-700">Kurang: {state.report.database.missing_tables.join(', ')}</span>
                )}
              </Row>
            </dl>
          </div>
        </div>
      )}

      {state.status === 'error' && (
        <div className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-800">
          <p>
            <span className="font-mono font-semibold">{state.error.code}</span>
            {state.error.status > 0 && <span className="text-red-600"> (HTTP {state.error.status})</span>}
            {' — '}
            {state.error.message}
          </p>
          <p className="mt-2 text-xs text-red-700">
            {state.error.status === 0
              ? 'Pastikan backend Go berjalan (go run ./cmd/api) dan origin frontend terdaftar di CORS_ALLOWED_ORIGINS.'
              : 'Backend aktif. Periksa apakah PostgreSQL berjalan dan DATABASE_URL di backend/.env sudah benar.'}
          </p>
        </div>
      )}

      {state.status !== 'loading' && (
        <p className="mt-4 text-right text-xs text-slate-400">Diperiksa: {formatTime(state.checkedAt)}</p>
      )}
    </section>
  );
}

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <ConnectionCard />

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">4 Pilar PRIMA</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {pillarNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                to={item.path}
                className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-300 hover:shadow"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="rounded-lg bg-sky-50 p-2 text-sky-700">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h3 className="font-semibold text-slate-900 group-hover:text-sky-700">{item.label}</h3>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                    Belum dibangun
                  </span>
                </div>
                <p className="mt-3 text-sm text-slate-600">{item.description}</p>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
