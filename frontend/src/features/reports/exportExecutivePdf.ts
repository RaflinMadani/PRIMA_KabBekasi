import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { HygieneSummary } from '../hygiene/types';
import {
  HEALTH_STATUS_LABELS,
  ISSUE_TYPE_LABELS,
  type DashboardSummary,
} from '../monitoring/types';
import {
  ESCALATION_TARGET_LABELS,
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  type TicketItem,
  type TicketSummary,
} from '../tickets/types';
import { formatDateTimeWIB } from '../../lib/format-date';

export interface ExportExecutivePdfParams {
  summary: DashboardSummary;
  hygieneSummary: HygieneSummary | null;
  tickets?: TicketItem[];
  ticketSummary?: TicketSummary | null;
  scopedOpd?: string | null;
  printedBy?: string | null;
}

export interface ExportTicketsReportPdfParams {
  tickets: TicketItem[];
  ticketSummary?: TicketSummary | null;
  scopedOpd?: string | null;
  filterSummary?: string | null;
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

function getLastTableY(doc: jsPDF, fallback: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? fallback;
}

function truncateNote(note: string | null | undefined, maxLen = 140): string {
  const clean = (note ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '-';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 3)}...`;
}

function deriveTicketSummary(tickets: TicketItem[], provided?: TicketSummary | null): TicketSummary {
  if (provided) return provided;
  let open = 0;
  let inProgress = 0;
  let resolved = 0;
  let closed = 0;
  let escalatedActive = 0;
  let escalatedTotal = 0;
  for (const t of tickets) {
    if (t.status === 'open') open += 1;
    else if (t.status === 'in_progress') inProgress += 1;
    else if (t.status === 'resolved') resolved += 1;
    else if (t.status === 'closed') closed += 1;
    if (t.escalated_csirt || t.escalation_target === 'bekasikab_csirt') {
      escalatedTotal += 1;
      if (t.status === 'open' || t.status === 'in_progress') {
        escalatedActive += 1;
      }
    }
  }
  return {
    total: tickets.length,
    open,
    in_progress: inProgress,
    active: open + inProgress,
    resolved,
    closed,
    escalated_csirt_active: escalatedActive,
    escalated_csirt_total: escalatedTotal,
  };
}

function drawReportHeader(
  doc: jsPDF,
  opts: {
    title: string;
    subtitle?: string | null;
    logoDataUrl: string | null;
    printedAt: string;
    printedBy?: string | null;
    scopedOpd?: string | null;
    marginX: number;
  },
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const { marginX, logoDataUrl, title, subtitle, printedAt, printedBy, scopedOpd } = opts;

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
  doc.text(title, headerTextX, 20.5);

  const subParts: string[] = [];
  if (scopedOpd && scopedOpd.trim() !== '') {
    subParts.push(`Cakupan OPD: ${scopedOpd.trim()}`);
  }
  if (subtitle && subtitle.trim() !== '') {
    subParts.push(subtitle.trim());
  }

  let dividerY = 26.5;
  if (subParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(11, 123, 94);
    doc.text(subParts.join('  |  '), headerTextX, 25);
    dividerY = 28.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(92, 99, 94);
  const metaRightX = pageWidth - marginX;
  doc.text(`Dicetak: ${printedAt} WIB`, metaRightX, 14.5, { align: 'right' });
  if (printedBy && printedBy.trim() !== '') {
    doc.text(`Oleh: ${printedBy.trim()}`, metaRightX, 19.5, { align: 'right' });
  }

  doc.setDrawColor(31, 36, 33);
  doc.setLineWidth(0.5);
  doc.line(marginX, dividerY, pageWidth - marginX, dividerY);
  return dividerY;
}

function drawTicketsRecapSection(
  doc: jsPDF,
  opts: {
    tickets: TicketItem[];
    sectionTitle: string;
    startY: number;
    marginX: number;
    contentWidth: number;
  },
) {
  const { tickets, sectionTitle, startY, marginX, contentWidth } = opts;
  const pageHeight = doc.internal.pageSize.getHeight();
  let titleY = startY;
  if (titleY > pageHeight - 36) {
    doc.addPage();
    titleY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(31, 36, 33);
  doc.text(`${sectionTitle} (${tickets.length})`, marginX, titleY);

  if (tickets.length === 0) {
    autoTable(doc, {
      startY: titleY + 2.5,
      margin: { left: marginX, right: marginX, bottom: 18 },
      tableWidth: contentWidth,
      theme: 'grid',
      body: [['Tidak ada tiket insiden pada cakupan dan filter saat ini.']],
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
    return;
  }

  const rows = tickets.map((t) => {
    const serviceCell = `${t.service_name}\n${t.opd_name}`;
    const dateLines = [`Dibuat: ${formatDateTimeWIB(t.created_at)} WIB`];
    if (t.resolved_at) {
      dateLines.push(`Selesai: ${formatDateTimeWIB(t.resolved_at)} WIB`);
    }
    if (t.closed_at) {
      dateLines.push(`Tutup: ${formatDateTimeWIB(t.closed_at)} WIB`);
    }
    return [
      t.ticket_code,
      serviceCell,
      TICKET_CATEGORY_LABELS[t.category] ?? t.category,
      TICKET_PRIORITY_LABELS[t.priority] ?? t.priority,
      TICKET_STATUS_LABELS[t.status] ?? t.status,
      ESCALATION_TARGET_LABELS[t.escalation_target] ?? t.escalation_target,
      dateLines.join('\n'),
      truncateNote(t.resolution_note),
    ];
  });

  autoTable(doc, {
    startY: titleY + 2.5,
    margin: { left: marginX, right: marginX, top: 14, bottom: 18 },
    tableWidth: contentWidth,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    head: [
      [
        'Kode Tiket',
        'Layanan & OPD',
        'Kategori',
        'Prioritas',
        'Status',
        'Target Eskalasi',
        'Tanggal (WIB)',
        'Ringkasan Penyelesaian',
      ],
    ],
    body: rows,
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: { top: 2, right: 2, bottom: 2, left: 2 },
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
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [250, 249, 246],
    },
    columnStyles: {
      0: { cellWidth: 25, fontStyle: 'bold' },
      1: { cellWidth: 50 },
      2: { cellWidth: 24 },
      3: { cellWidth: 18 },
      4: { cellWidth: 22 },
      5: { cellWidth: 28 },
      6: { cellWidth: 42 },
      7: { cellWidth: 60 },
    },
  });
}

function drawFooterAllPages(doc: jsPDF, label: string, marginX: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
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
    doc.text(label, marginX, pageHeight - 7.5);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, {
      align: 'right',
    });
  }
}

export async function exportExecutivePdf({
  summary,
  hygieneSummary,
  tickets = [],
  ticketSummary,
  scopedOpd,
  printedBy,
}: ExportExecutivePdfParams): Promise<string> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const now = new Date();
  const printedAt = formatDateTimeWIB(now);
  const logoDataUrl = await loadImageAsDataUrl('/logo-prima-mark.png');

  const dividerY = drawReportHeader(doc, {
    title: 'Laporan Eksekutif PRIMA: Kesehatan, Kebersihan Data, dan Insiden Layanan Digital',
    logoDataUrl,
    printedAt,
    printedBy,
    scopedOpd,
    marginX,
  });

  const downAndErrorCount = summary.status_counts.down + summary.status_counts.error;
  const hygieneScoreText = hygieneSummary ? `${hygieneSummary.hygiene_score.toFixed(1)} / 100` : '-';
  const hygieneSubText = hygieneSummary
    ? `${hygieneSummary.total_issues} temuan (${hygieneSummary.clean_services}/${hygieneSummary.total_services} bersih)`
    : 'Belum tersedia';
  const fullTicketSummary = deriveTicketSummary(tickets, ticketSummary);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(31, 36, 33);
  doc.text('Ringkasan Indikator Utama (KPI)', marginX, dividerY + 6);

  autoTable(doc, {
    startY: dividerY + 8,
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

  const afterFirstKpiY = getLastTableY(doc, 52);

  autoTable(doc, {
    startY: afterFirstKpiY + 2.5,
    margin: { left: marginX, right: marginX },
    tableWidth: contentWidth,
    theme: 'grid',
    head: [
      [
        'Skor Kebersihan Data',
        'Ringkasan Audit Data',
        'Rekap Tiket (Semua Status)',
        'Eskalasi CSIRT',
        'Pengamatan Terakhir',
      ],
    ],
    body: [
      [
        hygieneScoreText,
        hygieneSubText,
        `Total ${fullTicketSummary.total} (${fullTicketSummary.open} terbuka, ${fullTicketSummary.in_progress} diproses, ${fullTicketSummary.resolved} selesai, ${fullTicketSummary.closed} ditutup)`,
        `${fullTicketSummary.escalated_csirt_total} total (${fullTicketSummary.escalated_csirt_active} aktif)`,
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
      fontSize: 8.5,
    },
  });

  const afterKpiY = getLastTableY(doc, 70);

  // Bagian 1: Layanan Prioritas Bermasalah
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

  // Bagian 2: Rekapitulasi Tiket Insiden (Semua Status)
  const afterIssuesY = getLastTableY(doc, 110);
  drawTicketsRecapSection(doc, {
    tickets,
    sectionTitle: 'Rekapitulasi Tiket Insiden (Semua Status)',
    startY: afterIssuesY + 8,
    marginX,
    contentWidth,
  });

  drawFooterAllPages(doc, 'Laporan Eksekutif PRIMA Kabupaten Bekasi', marginX);

  const filename = `prima-laporan-eksekutif-${getWibDateTag(now)}.pdf`;
  doc.save(filename);
  return filename;
}

export async function exportTicketsReportPdf({
  tickets,
  ticketSummary,
  scopedOpd,
  filterSummary,
  printedBy,
}: ExportTicketsReportPdfParams): Promise<string> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const now = new Date();
  const printedAt = formatDateTimeWIB(now);
  const logoDataUrl = await loadImageAsDataUrl('/logo-prima-mark.png');

  const dividerY = drawReportHeader(doc, {
    title: 'Laporan Rekapitulasi Tiket Insiden & Eskalasi PRIMA',
    subtitle: filterSummary ? `Filter: ${filterSummary}` : null,
    logoDataUrl,
    printedAt,
    printedBy,
    scopedOpd,
    marginX,
  });

  const fullSummary = deriveTicketSummary(tickets, ticketSummary);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(31, 36, 33);
  doc.text('Ringkasan Status Tiket', marginX, dividerY + 6);

  autoTable(doc, {
    startY: dividerY + 8,
    margin: { left: marginX, right: marginX },
    tableWidth: contentWidth,
    theme: 'grid',
    head: [
      [
        'Total Tiket',
        'Terbuka (Open)',
        'Diproses (In Progress)',
        'Selesai (Resolved)',
        'Ditutup (Closed)',
        'Eskalasi CSIRT (Total / Aktif)',
      ],
    ],
    body: [
      [
        String(fullSummary.total),
        String(fullSummary.open),
        String(fullSummary.in_progress),
        String(fullSummary.resolved),
        String(fullSummary.closed),
        `${fullSummary.escalated_csirt_total} / ${fullSummary.escalated_csirt_active}`,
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
      fontSize: 10,
    },
  });

  const afterSummaryY = getLastTableY(doc, 52);
  drawTicketsRecapSection(doc, {
    tickets,
    sectionTitle: 'Daftar Tiket Insiden',
    startY: afterSummaryY + 7,
    marginX,
    contentWidth,
  });

  drawFooterAllPages(doc, 'Laporan Tiket & Eskalasi PRIMA Kabupaten Bekasi', marginX);

  const filename = `prima-laporan-tiket-${getWibDateTag(now)}.pdf`;
  doc.save(filename);
  return filename;
}
