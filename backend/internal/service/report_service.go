package service

import (
	"bytes"
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/similarity"
)

// utf8BOM adalah prefix 3-byte agar Microsoft Excel di Windows langsung membaca encoding UTF-8 dengan rapi.
var utf8BOM = []byte{0xEF, 0xBB, 0xBF}

var wibZone = time.FixedZone("WIB", 7*3600)

// ServiceExportStore adalah kontrak repository layanan untuk ekspor CSV.
type ServiceExportStore interface {
	ListAllForExport(ctx context.Context, filter repository.ServiceFilter) ([]repository.ServiceRecord, error)
}

// SimilarityExportStore adalah kontrak repository pasangan kemiripan untuk ekspor CSV.
type SimilarityExportStore interface {
	ListAllPairsForExport(ctx context.Context, filter repository.SimilarityPairFilter) ([]repository.SimilarityPairRecord, error)
}

// TicketExportStore adalah kontrak repository tiket untuk ekspor CSV dan JSON laporan eksekutif.
type TicketExportStore interface {
	ListAllForExport(ctx context.Context, filter repository.TicketFilter) ([]repository.TicketRecord, error)
	GetSummary(ctx context.Context, scopedOPD string) (repository.TicketSummary, error)
}

// TicketsExportMeta menyimpan ringkasan lengkap ekspor tiket (semua status) untuk konsumen PDF/JSON.
type TicketsExportMeta struct {
	Total     int                      `json:"total"`
	ScopedOPD *string                  `json:"scoped_opd,omitempty"`
	Summary   repository.TicketSummary `json:"summary"`
}

// TicketsJSONReportResult menyimpan seluruh daftar tiket non-paginasi beserta ringkasan status.
type TicketsJSONReportResult struct {
	Items []repository.TicketRecord
	Meta  TicketsExportMeta
}

// CSVReportResult menyimpan isi CSV UTF-8 BOM beserta nama file unduhan.
type CSVReportResult struct {
	Filename string
	Data     []byte
}

// ReportService menghasilkan laporan eksekutif CSV UTF-8 BOM dengan penegakan RBAC per role & OPD.
type ReportService struct {
	services   ServiceExportStore
	similarity SimilarityExportStore
	tickets    TicketExportStore
	nowFn      func() time.Time
}

// NewReportService membuat ReportService.
func NewReportService(
	services ServiceExportStore,
	similarityStore SimilarityExportStore,
	tickets TicketExportStore,
) *ReportService {
	return &ReportService{
		services:   services,
		similarity: similarityStore,
		tickets:    tickets,
		nowFn:      time.Now,
	}
}

// StreamServicesCSV menulis CSV UTF-8 BOM katalog layanan secara streaming langsung ke io.Writer.
// beforeWrite dipanggil setelah validasi & query selesai agar header HTTP dapat diset sebelum body ditulis.
func (s *ReportService) StreamServicesCSV(
	ctx context.Context,
	actor auth.Identity,
	filter repository.ServiceFilter,
	w io.Writer,
	beforeWrite func(filename string),
) error {
	scopedOPD, err := resolveScopedOPD(actor)
	if err != nil {
		return err
	}
	if scopedOPD != "" {
		filter.OPDName = scopedOPD
	}

	if filter.Category != "" && !isValidCategory(filter.Category) {
		return fmt.Errorf("%w: kategori tidak valid", ErrValidation)
	}
	if filter.LifecycleStatus != "" && !isValidLifecycleStatus(filter.LifecycleStatus) {
		return fmt.Errorf("%w: status siklus hidup tidak valid", ErrValidation)
	}
	if filter.HealthStatus != "" && !isValidHealthStatusFilter(filter.HealthStatus) {
		return fmt.Errorf("%w: filter status kesehatan tidak valid", ErrValidation)
	}

	records, err := s.services.ListAllForExport(ctx, filter)
	if err != nil {
		return err
	}

	dateTag := s.nowFn().In(wibZone).Format("20060102")
	filename := fmt.Sprintf("prima-services-%s.csv", dateTag)
	if beforeWrite != nil {
		beforeWrite(filename)
	}

	header := []string{
		"ID",
		"Nama Layanan",
		"Akronim",
		"OPD",
		"URL",
		"Kategori",
		"Kepemilikan",
		"Lingkup Akses",
		"Status Siklus",
		"PIC",
		"Kontak PIC",
		"Monitoring Aktif",
		"Status Kesehatan Terakhir",
		"Kode HTTP",
		"Latensi (ms)",
		"Sisa SSL (hari)",
		"Jumlah Anomali",
		"Waktu Cek Terakhir",
	}

	return streamCSVWithBOM(w, header, len(records), func(i int) []string {
		r := records[i]
		return []string{
			strconv.FormatInt(r.ID, 10),
			sanitizeCSVText(r.Name),
			sanitizeCSVText(derefStr(r.Acronym)),
			sanitizeCSVText(r.OPDName),
			sanitizeCSVText(derefStr(r.URL)),
			r.Category,
			r.Ownership,
			r.AccessScope,
			r.LifecycleStatus,
			sanitizeCSVText(derefStr(r.PICName)),
			sanitizeCSVText(derefStr(r.PICContact)),
			formatBoolID(r.MonitoringEnabled),
			formatHealthStatus(r.LastHealthStatus),
			formatIntPtr(r.LastHTTPStatus),
			formatIntPtr(r.LastLatencyMs),
			formatIntPtr(r.LastSSLDaysRemaining),
			strconv.Itoa(r.LastAnomalyCount),
			formatTimePtrWIB(r.LastCheckedAt),
		}
	})
}

// ExportServicesCSV menghasilkan CSV UTF-8 BOM rekap katalog layanan dalam []byte (wrapper di atas StreamServicesCSV).
func (s *ReportService) ExportServicesCSV(
	ctx context.Context,
	actor auth.Identity,
	filter repository.ServiceFilter,
) (CSVReportResult, error) {
	var buf bytes.Buffer
	var filename string
	if err := s.StreamServicesCSV(ctx, actor, filter, &buf, func(fn string) { filename = fn }); err != nil {
		return CSVReportResult{}, err
	}
	return CSVReportResult{Filename: filename, Data: buf.Bytes()}, nil
}

// StreamSimilarityCSV menulis CSV UTF-8 BOM pasangan kemiripan secara streaming langsung ke io.Writer.
func (s *ReportService) StreamSimilarityCSV(
	ctx context.Context,
	actor auth.Identity,
	filter repository.SimilarityPairFilter,
	w io.Writer,
	beforeWrite func(filename string),
) error {
	if actor.Role != auth.RoleAdminKominfo && actor.Role != auth.RoleTimCSIRT {
		return fmt.Errorf("%w: laporan kemiripan layanan hanya dapat diunduh oleh Admin Kominfo dan Tim CSIRT", ErrForbidden)
	}

	filter.Category = strings.TrimSpace(filter.Category)
	if filter.Category != "" && !similarity.ValidCategories[filter.Category] {
		return fmt.Errorf("%w: kategori kemiripan tidak valid", ErrValidation)
	}
	filter.ReviewStatus = strings.TrimSpace(filter.ReviewStatus)
	if filter.ReviewStatus != "" && !similarity.ValidReviewStatuses[filter.ReviewStatus] {
		return fmt.Errorf("%w: status tinjauan tidak valid", ErrValidation)
	}

	records, err := s.similarity.ListAllPairsForExport(ctx, filter)
	if err != nil {
		return err
	}

	dateTag := s.nowFn().In(wibZone).Format("20060102")
	filename := fmt.Sprintf("prima-similarity-%s.csv", dateTag)
	if beforeWrite != nil {
		beforeWrite(filename)
	}

	header := []string{
		"ID Pasangan",
		"Layanan A",
		"OPD A",
		"URL A",
		"Layanan B",
		"OPD B",
		"URL B",
		"Skor Gabungan (%)",
		"Skor Cosine (%)",
		"Skor Jaccard (%)",
		"Cosine Deskripsi (%)",
		"URL Identik",
		"Kategori Temuan",
		"Kata Kunci Beririsan",
		"Status Review",
		"Catatan Review",
		"Peninjau",
		"Waktu Review",
		"Waktu Analisis",
	}

	return streamCSVWithBOM(w, header, len(records), func(i int) []string {
		r := records[i]
		return []string{
			strconv.FormatInt(r.ID, 10),
			sanitizeCSVText(r.ServiceA.Name),
			sanitizeCSVText(r.ServiceA.OPDName),
			sanitizeCSVText(derefStr(r.ServiceA.URL)),
			sanitizeCSVText(r.ServiceB.Name),
			sanitizeCSVText(r.ServiceB.OPDName),
			sanitizeCSVText(derefStr(r.ServiceB.URL)),
			formatPercent(r.CombinedScore),
			formatPercent(r.CosineScore),
			formatPercent(r.JaccardScore),
			formatPercent(r.DescriptionCosine),
			formatBoolID(r.SameURL),
			r.Category,
			sanitizeCSVText(strings.Join(r.SharedKeywords, "; ")),
			r.ReviewStatus,
			sanitizeCSVText(derefStr(r.ReviewNote)),
			sanitizeCSVText(derefStr(r.ReviewedByName)),
			formatTimePtrWIB(r.ReviewedAt),
			formatTimeWIB(r.ComputedAt),
		}
	})
}

// ExportSimilarityCSV menghasilkan CSV UTF-8 BOM rekap pasangan kemiripan dalam []byte (wrapper di atas StreamSimilarityCSV).
func (s *ReportService) ExportSimilarityCSV(
	ctx context.Context,
	actor auth.Identity,
	filter repository.SimilarityPairFilter,
) (CSVReportResult, error) {
	var buf bytes.Buffer
	var filename string
	if err := s.StreamSimilarityCSV(ctx, actor, filter, &buf, func(fn string) { filename = fn }); err != nil {
		return CSVReportResult{}, err
	}
	return CSVReportResult{Filename: filename, Data: buf.Bytes()}, nil
}

func normalizeTicketExportFilter(actor auth.Identity, filter repository.TicketFilter) (repository.TicketFilter, error) {
	scopedOPD, err := resolveScopedOPD(actor)
	if err != nil {
		return repository.TicketFilter{}, err
	}
	filter.ScopedOPD = scopedOPD

	filter.Status = strings.TrimSpace(filter.Status)
	if filter.Status != "" && filter.Status != "active" && !isValidTicketStatus(filter.Status) {
		return repository.TicketFilter{}, fmt.Errorf("%w: filter status tiket tidak valid", ErrValidation)
	}
	filter.Priority = strings.TrimSpace(filter.Priority)
	if filter.Priority != "" && !isValidTicketPriority(filter.Priority) {
		return repository.TicketFilter{}, fmt.Errorf("%w: filter prioritas tiket tidak valid", ErrValidation)
	}
	filter.Category = strings.TrimSpace(filter.Category)
	if filter.Category != "" && !isValidTicketCategory(filter.Category) {
		return repository.TicketFilter{}, fmt.Errorf("%w: filter kategori tiket tidak valid", ErrValidation)
	}
	filter.Source = strings.TrimSpace(filter.Source)
	if filter.Source != "" && !isValidTicketSource(filter.Source) {
		return repository.TicketFilter{}, fmt.Errorf("%w: filter sumber tiket tidak valid", ErrValidation)
	}
	return filter, nil
}

// ExportTicketsJSON menghasilkan seluruh daftar tiket non-paginasi (semua status) beserta ringkasan lengkap
// untuk ekspor PDF Laporan Eksekutif di Dashboard dengan isolasi ScopedOPD identik dengan ExportTicketsCSV.
func (s *ReportService) ExportTicketsJSON(
	ctx context.Context,
	actor auth.Identity,
	filter repository.TicketFilter,
) (TicketsJSONReportResult, error) {
	normalized, err := normalizeTicketExportFilter(actor, filter)
	if err != nil {
		return TicketsJSONReportResult{}, err
	}

	records, err := s.tickets.ListAllForExport(ctx, normalized)
	if err != nil {
		return TicketsJSONReportResult{}, err
	}
	summary, err := s.tickets.GetSummary(ctx, normalized.ScopedOPD)
	if err != nil {
		return TicketsJSONReportResult{}, err
	}

	var scopedPtr *string
	if normalized.ScopedOPD != "" {
		v := normalized.ScopedOPD
		scopedPtr = &v
	}

	return TicketsJSONReportResult{
		Items: records,
		Meta: TicketsExportMeta{
			Total:     len(records),
			ScopedOPD: scopedPtr,
			Summary:   summary,
		},
	}, nil
}

// StreamTicketsCSV menulis CSV UTF-8 BOM rekap daftar tiket secara streaming langsung ke io.Writer.
func (s *ReportService) StreamTicketsCSV(
	ctx context.Context,
	actor auth.Identity,
	filter repository.TicketFilter,
	w io.Writer,
	beforeWrite func(filename string),
) error {
	normalized, err := normalizeTicketExportFilter(actor, filter)
	if err != nil {
		return err
	}

	records, err := s.tickets.ListAllForExport(ctx, normalized)
	if err != nil {
		return err
	}

	dateTag := s.nowFn().In(wibZone).Format("20060102")
	filename := fmt.Sprintf("prima-tickets-%s.csv", dateTag)
	if beforeWrite != nil {
		beforeWrite(filename)
	}

	header := []string{
		"Kode Tiket",
		"Judul",
		"Layanan Terdampak",
		"OPD",
		"Kategori",
		"Sumber Temuan",
		"Prioritas",
		"Status",
		"Target Eskalasi",
		"Eskalasi CSIRT",
		"Pelapor",
		"Penanggung Jawab",
		"Catatan Penyelesaian",
		"Waktu Dibuat",
		"Waktu Eskalasi CSIRT",
		"Waktu Diselesaikan",
		"Waktu Ditutup",
	}

	return streamCSVWithBOM(w, header, len(records), func(i int) []string {
		r := records[i]
		return []string{
			r.TicketCode,
			sanitizeCSVText(r.Title),
			sanitizeCSVText(r.ServiceName),
			sanitizeCSVText(r.OPDName),
			r.Category,
			r.Source,
			r.Priority,
			r.Status,
			r.EscalationTarget,
			formatBoolID(r.EscalatedCSIRT),
			sanitizeCSVText(r.ReporterName),
			sanitizeCSVText(derefStr(r.AssigneeName)),
			sanitizeCSVText(derefStr(r.ResolutionNote)),
			formatTimeWIB(r.CreatedAt),
			formatTimePtrWIB(r.EscalatedAt),
			formatTimePtrWIB(r.ResolvedAt),
			formatTimePtrWIB(r.ClosedAt),
		}
	})
}

// ExportTicketsCSV menghasilkan CSV UTF-8 BOM rekap daftar tiket dalam []byte (wrapper di atas StreamTicketsCSV).
func (s *ReportService) ExportTicketsCSV(
	ctx context.Context,
	actor auth.Identity,
	filter repository.TicketFilter,
) (CSVReportResult, error) {
	var buf bytes.Buffer
	var filename string
	if err := s.StreamTicketsCSV(ctx, actor, filter, &buf, func(fn string) { filename = fn }); err != nil {
		return CSVReportResult{}, err
	}
	return CSVReportResult{Filename: filename, Data: buf.Bytes()}, nil
}

func streamCSVWithBOM(w io.Writer, header []string, count int, rowAt func(i int) []string) error {
	if _, err := w.Write(utf8BOM); err != nil {
		return err
	}
	cw := csv.NewWriter(w)
	if err := cw.Write(header); err != nil {
		return err
	}
	for i := 0; i < count; i++ {
		if err := cw.Write(rowAt(i)); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

// sanitizeCSVText mencegah CSV formula injection pada Microsoft Excel untuk kolom teks bebas.
func sanitizeCSVText(s string) string {
	cleaned := strings.ReplaceAll(s, "\r\n", " ")
	cleaned = strings.ReplaceAll(cleaned, "\n", " ")
	cleaned = strings.ReplaceAll(cleaned, "\r", " ")
	if cleaned == "" {
		return ""
	}
	if cleaned[0] == '\t' {
		return "'" + cleaned
	}
	trimmed := strings.TrimLeft(cleaned, " \v\f")
	if trimmed == "" {
		return cleaned
	}
	switch trimmed[0] {
	case '=', '+', '@', '\t':
		return "'" + cleaned
	case '-':
		if len(trimmed) > 1 && (trimmed[1] < '0' || trimmed[1] > '9') {
			return "'" + cleaned
		}
	}
	return cleaned
}

func derefStr(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func formatIntPtr(v *int) string {
	if v == nil {
		return ""
	}
	return strconv.Itoa(*v)
}

func formatBoolID(b bool) string {
	if b {
		return "Ya"
	}
	return "Tidak"
}

func formatHealthStatus(s *string) string {
	if s == nil || strings.TrimSpace(*s) == "" {
		return "unchecked"
	}
	return *s
}

func formatPercent(v float64) string {
	return fmt.Sprintf("%.2f", v*100)
}

func formatTimeWIB(t time.Time) string {
	return t.In(wibZone).Format("2006-01-02 15:04:05 WIB")
}

func formatTimePtrWIB(t *time.Time) string {
	if t == nil {
		return ""
	}
	return formatTimeWIB(*t)
}
