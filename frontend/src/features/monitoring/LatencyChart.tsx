import { formatDateTimeWIB } from '../../lib/format-date';
import { HEALTH_STATUS_LABELS, type HealthCheckRecord, type HealthCheckStatus } from './types';

interface LatencyChartProps {
  records: HealthCheckRecord[];
}

const DOT_COLORS: Record<HealthCheckStatus, string> = {
  up: 'var(--color-status-up)',
  degraded: 'var(--color-status-warn)',
  down: 'var(--color-status-down)',
  anomaly: 'var(--color-status-anomaly)',
  error: 'var(--color-status-error)',
  skipped: 'var(--color-ink-muted)',
};

function formatShortTime(iso: string) {
  return formatDateTimeWIB(iso);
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
      <div className="flex h-44 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line bg-surface-subtle/60 px-4 text-center text-sm text-ink-muted">
        <p className="font-medium text-ink">Belum ada data latensi untuk ditampilkan.</p>
        <p className="text-xs text-ink-muted">
          Jalankan &ldquo;Cek Sekarang&rdquo; untuk merekam titik waktu respons layanan.
        </p>
      </div>
    );
  }

  const latencies = points.map((p) => p.latency_ms);
  const minVal = Math.min(...latencies);
  const maxVal = Math.max(...latencies);
  const avgVal = Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length);

  const width = 640;
  const height = 180;
  const padLeft = 48;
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
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-ink-muted">
        <span>
          Minimum: <strong className="font-mono font-semibold tabular-nums text-ink">{minVal} ms</strong>
        </span>
        <span>
          Rata-rata: <strong className="font-mono font-semibold tabular-nums text-ink">{avgVal} ms</strong>
        </span>
        <span>
          Maksimum: <strong className="font-mono font-semibold tabular-nums text-ink">{maxVal} ms</strong>
        </span>
        <span className="ml-auto font-mono text-[11px] tabular-nums text-ink-muted">
          {points.length} sampel terbaru
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-48 w-full min-w-[360px]"
          role="img"
          aria-label={`Grafik tren latensi ${points.length} sampel terakhir, rata-rata ${avgVal} ms`}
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
                  stroke="var(--color-line)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                  fill="var(--color-ink-muted)"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="var(--color-brand)" fillOpacity="0.10" />}
          {points.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="var(--color-brand)"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          )}

          {points.map((p, idx) => {
            const cx = xAt(idx);
            const cy = yAt(p.latency_ms);
            const fill = DOT_COLORS[p.status] ?? 'var(--color-brand)';
            return (
              <circle
                key={p.id}
                cx={cx}
                cy={cy}
                r="4"
                fill={fill}
                stroke="var(--color-surface)"
                strokeWidth="1.5"
              >
                <title>
                  {`${formatShortTime(p.checked_at)} | ${HEALTH_STATUS_LABELS[p.status]} (${p.latency_ms} ms${p.http_status_code ? `, HTTP ${p.http_status_code}` : ''})`}
                </title>
              </circle>
            );
          })}

          <text
            x={padLeft}
            y={height - 6}
            fontSize="10"
            fontFamily="var(--font-mono)"
            fill="var(--color-ink-muted)"
            textAnchor="start"
          >
            {formatShortTime(firstPoint.checked_at)}
          </text>
          {points.length > 1 && (
            <text
              x={width - padRight}
              y={height - 6}
              fontSize="10"
              fontFamily="var(--font-mono)"
              fill="var(--color-ink-muted)"
              textAnchor="end"
            >
              {formatShortTime(lastPoint.checked_at)}
            </text>
          )}
        </svg>
      </div>
    </div>
  );
}
