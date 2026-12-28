import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { HygieneSummary } from '../hygiene/types';
import {
  HEALTH_STATUS_LABELS,
  ISSUE_TYPE_LABELS,
  type DashboardSummary,
} from '../monitoring/types';
import { formatDateTimeWIB } from '../../lib/format-date';

export interface ExportExecutivePdfParams {
  summary: DashboardSummary;
  hygieneSummary: HygieneSummary | null;
  printedBy?: string | null;
}

function getWibDateTag(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}${month}${day}`;
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function exportExecutivePdf({
  summary,
  hygieneSummary,
  printedBy,
}: ExportExecutivePdfParams): Promise<string> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 269mm
  const now = new Date();
  const printedAt = formatDateTimeWIB(now);
  const logoDataUrl = await loadImageAsDataUrl('/logo-prima-mark.png');

  // Kop Laporan Eksekutif
  let headerTextX = marginX;
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX, 11, 13, 13);
      headerTextX = marginX + 16.5;
    } catch {
      headerTextX = marginX;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(92, 99, 94);
  doc.text(
    'PEMERINTAH KABUPATEN BEKASI - DINAS KOMUNIKASI, INFORMATIKA, PERSANDIAN DAN STATISTIK',
    headerTextX,
    14.5,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(31, 36, 33);
  doc.text(
    'Laporan Eksekutif PRIMA: Kesehatan, Kebersihan Data, dan Insiden Layanan Digital',
    headerTextX,
    20.5,
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(92, 99, 94);
  const metaRightX = pageWidth - marginX;
  doc.text(`Dicetak: ${printedAt} WIB`, metaRightX, 14.5, { align: 'right' });
  if (printedBy && printedBy.trim() !== '') {
    doc.text(`Oleh: ${printedBy.trim()}`, metaRightX, 19.5, { align: 'right' });
  }

  // Garis pemisah kop
  doc.setDrawColor(31, 36, 33);
  doc.setLineWidth(0.5);
  doc.line(marginX, 26.5, pageWidth - marginX, 26.5);

  // Ringkasan KPI (2 baris tabel terstruktur)
  const downAndErrorCount = summary.status_counts.down + summary.status_counts.error;
  const hygieneScoreText = hygieneSummary ? `${hygieneSummary.hygiene_score.toFixed(1)} / 100` : '-';
  const hygieneSubText = hygieneSummary
    ? `${hygieneSummary.total_issues} temuan (${hygieneSummary.clean_services}/${hygieneSummary.total_services} bersih)`
    : 'Belum tersedia';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(31, 36, 33);
  doc.text('Ringkasan Indikator Utama (KPI)', marginX, 32.5);

  autoTable(doc, {
    startY: 34.5,
    margin: { left: marginX, right: marginX },
    tableWidth: contentWidth,
    theme: 'grid',
    head: [
      [
        'Layanan Aktif',
        'Dapat Dipantau',
        'UP',
        'Lambat',
        'DOWN / Error',
        'Belum Dicek',
        'SSL Kritis',
        'Anomali Konten',
      ],
    ],
    body: [
      [
        String(summary.total_active_services),
        String(summary.monitorable_services),
        String(summary.status_counts.up),
        String(summary.status_counts.degraded),
        String(downAndErrorCount),
        String(summary.status_counts.unchecked),
        String(summary.ssl_critical_count),
        String(summary.anomaly_count),
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: { top: 2.2, right: 2.5, bottom: 2.2, left: 2.5 },
      halign: 'center',
      valign: 'middle',
      lineColor: [215, 211, 202],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 239, 233],
      textColor: [60, 66, 62],
      fontStyle: 'bold',
      fontSize: 8,
    },
    bodyStyles: {
      fillColor: [255, 255, 255],
      textColor: [31, 36, 33],
      fontStyle: 'bold',
      fontSize: 10.5,
    },
  });

  const afterFirstKpiY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 50;

  autoTable(doc, {
    startY: afterFirstKpiY + 2.5,
    margin: { left: marginX, right: marginX },
    tableWidth: contentWidth,
    theme: 'grid',
    head: [['Skor Kebersihan Data', 'Ringkasan Audit Data', 'Tiket Aktif', 'Eskalasi CSIRT', 'Pengamatan Terakhir']],
    body: [
      [
        hygieneScoreText,
        hygieneSubText,
        `${summary.ticket_summary.active_total} (${summary.ticket_summary.open} terbuka, ${summary.ticket_summary.in_progress} diproses)`,
        String(summary.ticket_summary.escalated_csirt),
        summary.last_run_at ? `${formatDateTimeWIB(summary.last_run_at)} WIB` : 'Belum ada pengamatan',
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 2.2, right: 3, bottom: 2.2, left: 3 },
      halign: 'left',
      valign: 'middle',
      lineColor: [215, 211, 202],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [241, 239, 233],
      textColor: [60, 66, 62],
      fontStyle: 'bold',
      fontSize: 8,
    },
    bodyStyles: {
      fillColor: [255, 255, 255],
      textColor: [31, 36, 33],
      fontStyle: 'bold',
      fontSize: 9,
    },
  });

  const afterKpiY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 68;

  // Judul Bagian Tabel Layanan Prioritas Bermasalah
  const tableTitleY = afterKpiY + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(31, 36, 33);
  doc.text(
    `Layanan Prioritas Bermasalah (${summary.priority_issues.length})`,
    marginX,
    tableTitleY,
  );

  if (summary.priority_issues.length === 0) {
    const emptyMsg =
      summary.status_counts.unchecked === summary.total_active_services
        ? 'Belum ada hasil pengecekan layanan. Jalankan pengecekan massal dari Dashboard untuk memulai pemantauan.'
        : 'Seluruh layanan terpantau tanpa temuan prioritas (tidak ada layanan DOWN, SSL kritis, atau anomali konten saat ini).';

    autoTable(doc, {
      startY: tableTitleY + 2.5,
      margin: { left: marginX, right: marginX, bottom: 18 },
      tableWidth: contentWidth,
      theme: 'grid',
      body: [[emptyMsg]],
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 6,
        halign: 'center',
        textColor: [92, 99, 94],
        fillColor: [250, 249, 246],
        lineColor: [215, 211, 202],
        lineWidth: 0.2,
      },
    });
  } else {
    const rows = summary.priority_issues.map((issue, idx) => {
      const nameParts = [issue.service_name];
      if (issue.acronym) nameParts.push(`(${issue.acronym})`);
      const serviceCell = issue.url
        ? `${nameParts.join(' ')}\n${issue.url}`
        : nameParts.join(' ');

      const statusLabel = issue.last_health_status
        ? (HEALTH_STATUS_LABELS[issue.last_health_status] ?? issue.last_health_status)
        : 'Belum Dicek';
      const statusLines = [statusLabel];
      if (issue.latency_ms !== null) {
        statusLines.push(`${issue.latency_ms} ms`);
      }
      if (issue.http_status_code !== null) {
        statusLines.push(`HTTP ${issue.http_status_code}`);
      }

      const detailLines: string[] = [];
      if (issue.issue_types.length > 0) {
        detailLines.push(issue.issue_types.map((t) => ISSUE_TYPE_LABELS[t] ?? t).join(', '));
      }
      if (issue.ssl_days_remaining !== null && issue.ssl_days_remaining < 30) {
        detailLines.push(
          issue.ssl_days_remaining < 0
            ? `SSL kedaluwarsa (${issue.ssl_days_remaining} hari)`
            : `Sisa SSL: ${issue.ssl_days_remaining} hari`,
        );
      }
      if (issue.anomaly_flags.length > 0) {
        detailLines.push(`Kata kunci: ${issue.anomaly_flags.join(', ')}`);
      }
      if (issue.error_message) {
        detailLines.push(issue.error_message);
      }

      return [
        String(idx + 1),
        serviceCell,
        issue.opd_name,
        statusLines.join('\n'),
        detailLines.length > 0 ? detailLines.join('\n') : '-',
        issue.checked_at ? `${formatDateTimeWIB(issue.checked_at)} WIB` : '-',
      ];
    });

    autoTable(doc, {
      startY: tableTitleY + 2.5,
      margin: { left: marginX, right: marginX, top: 14, bottom: 18 },
      tableWidth: contentWidth,
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'grid',
      head: [['No', 'Layanan & URL', 'OPD', 'Status & Latensi', 'Temuan / Detail', 'Waktu Pengamatan']],
      body: rows,
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: { top: 2.2, right: 2.5, bottom: 2.2, left: 2.5 },
        overflow: 'linebreak',
        valign: 'top',
        textColor: [31, 36, 33],
        lineColor: [215, 211, 202],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [11, 123, 94],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      alternateRowStyles: {
        fillColor: [250, 249, 246],
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 68 },
        2: { cellWidth: 48 },
        3: { cellWidth: 34 },
        4: { cellWidth: 74 },
        5: { cellWidth: 35 },
      },
    });
  }

  // Footer konsisten di setiap halaman
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    const footerLineY = pageHeight - 12;
    doc.setDrawColor(215, 211, 202);
    doc.setLineWidth(0.25);
    doc.line(marginX, footerLineY, pageWidth - marginX, footerLineY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(92, 99, 94);
    doc.text('Laporan Eksekutif PRIMA Kabupaten Bekasi', marginX, pageHeight - 7.5);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const filename = `prima-laporan-eksekutif-${getWibDateTag(now)}.pdf`;
  doc.save(filename);
  return filename;
}
