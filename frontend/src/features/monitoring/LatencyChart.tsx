import { HEALTH_STATUS_LABELS, type HealthCheckRecord, type HealthCheckStatus } from './types';

interface LatencyChartProps {
  records: HealthCheckRecord[];
}

const DOT_COLORS: Record<HealthCheckStatus, string> = {
  up: '#10b981',
  degraded: '#f59e0b',
  down: '#ef4444',
  anomaly: '#e11d48',
  error: '#f97316',
  skipped: '#94a3b8',
};

function formatShortTime(iso: string) {
  return new Date(iso).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function LatencyChart({ records }: LatencyChartProps) {
  // Urutkan kronologis (terlama -> terbaru) dan ambil entri yang punya nilai latensi.
  const points = [...records]
    .reverse()
    .filter((r): r is HealthCheckRecord & { latency_ms: number } => r.latency_ms !== null);

  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  if (!firstPoint || !lastPoint) {
    return (
      <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/60 text-sm text-slate-500">
        Belum ada data latensi untuk ditampilkan.
      </div>
    );
  }

  const latencies = points.map((p) => p.latency_ms);
  const minVal = Math.min(...latencies);
  const maxVal = Math.max(...latencies);
  const avgVal = Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length);

  const width = 640;
  const height = 180;
  const padLeft = 46;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yMax = Math.max(maxVal * 1.15, 100);
  const xAt = (idx: number) =>
    points.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (points.length - 1)) * plotW;
  const yAt = (val: number) => padTop + plotH - (val / yMax) * plotH;

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xAt(idx).toFixed(1)} ${yAt(p.latency_ms).toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 1
      ? `${linePath} L ${xAt(points.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, Math.round(yMax / 2), Math.round(yMax)];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span>
          Minimum: <strong className="font-mono text-slate-900">{minVal} ms</strong>
        </span>
        <span>
          Rata-rata: <strong className="font-mono text-slate-900">{avgVal} ms</strong>
        </span>
        <span>
          Maksimum: <strong className="font-mono text-slate-900">{maxVal} ms</strong>
        </span>
        <span className="ml-auto text-slate-400">{points.length} sampel terbaru</span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-48 w-full min-w-[360px]"
          role="img"
          aria-label="Grafik latensi pengecekan layanan"
        >
          {yTicks.map((tick) => {
            const y = yAt(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="3 3"
                />
                <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="10" fill="#64748b">
                  {tick}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="rgba(14, 165, 233, 0.10)" />}
          {points.length > 1 && (
            <path d={linePath} fill="none" stroke="#0284c7" strokeWidth="2" strokeLinejoin="round" />
          )}

          {points.map((p, idx) => {
            const cx = xAt(idx);
            const cy = yAt(p.latency_ms);
            const fill = DOT_COLORS[p.status] ?? '#0284c7';
            return (
              <circle key={p.id} cx={cx} cy={cy} r="4" fill={fill} stroke="#ffffff" strokeWidth="1.5">
                <title>
                  {`${formatShortTime(p.checked_at)} — ${HEALTH_STATUS_LABELS[p.status]} (${p.latency_ms} ms${p.http_status_code ? `, HTTP ${p.http_status_code}` : ''})`}
                </title>
              </circle>
            );
          })}

          <text x={padLeft} y={height - 6} fontSize="10" fill="#64748b" textAnchor="start">
            {formatShortTime(firstPoint.checked_at)}
          </text>
          {points.length > 1 && (
            <text x={width - padRight} y={height - 6} fontSize="10" fill="#64748b" textAnchor="end">
              {formatShortTime(lastPoint.checked_at)}
            </text>
          )}
        </svg>
      </div>
    </div>
  );
}
