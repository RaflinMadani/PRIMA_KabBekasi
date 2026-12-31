package service

import (
	"bufio"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

var (
	// ErrNotFound dikembalikan bila resource layanan tidak ditemukan.
	ErrNotFound = errors.New("layanan tidak ditemukan")
	// ErrForbidden dikembalikan bila pengguna tidak berhak memodifikasi layanan terkait.
	ErrForbidden = errors.New("tidak memiliki akses untuk tindakan ini")
	// ErrCSVRowLimitExceeded dikembalikan bila jumlah baris data CSV melebihi batas maksimum.
	ErrCSVRowLimitExceeded = errors.New("jumlah baris CSV melebihi batas maksimum")
)

// DefaultCSVImportMaxRows adalah batas default jumlah baris data per unggahan CSV.
const DefaultCSVImportMaxRows = 1000

// ServiceBatchStore adalah interface opsional untuk penyimpanan massal CSV secara transaksional/batch.
type ServiceBatchStore interface {
	CreateBatch(ctx context.Context, inputs []repository.ServiceInput) (int, error)
}

// ServiceStore adalah kontrak repository yang dibutuhkan ServiceCatalogService.
type ServiceStore interface {
	List(ctx context.Context, filter repository.ServiceFilter) ([]repository.ServiceRecord, int, error)
	ListOPDs(ctx context.Context) ([]string, error)
	GetByID(ctx context.Context, id int64) (repository.ServiceRecord, error)
	Create(ctx context.Context, in repository.ServiceInput) (repository.ServiceRecord, error)
	Update(ctx context.Context, id int64, in repository.ServiceInput) (repository.ServiceRecord, error)
	Archive(ctx context.Context, id int64) (repository.ServiceRecord, error)
}

// PaginationMeta berisi metadata pagination standar PRIMA.
type PaginationMeta struct {
	Page       int `json:"page"`
	PerPage    int `json:"per_page"`
	Total      int `json:"total"`
	TotalPages int `json:"total_pages"`
}

// ServiceListResult menyimpan daftar layanan beserta metadata pagination.
type ServiceListResult struct {
	Items []repository.ServiceRecord
	Meta  PaginationMeta
}

// ServicePayload adalah payload input dari API untuk membuat atau mengubah layanan.
type ServicePayload struct {
	Name              string  `json:"name"`
	Acronym           *string `json:"acronym"`
	URL               *string `json:"url"`
	Description       string  `json:"description"`
	OPDName           string  `json:"opd_name"`
	Category          string  `json:"category"`
	Ownership         string  `json:"ownership"`
	AccessScope       string  `json:"access_scope"`
	LifecycleStatus   string  `json:"lifecycle_status"`
	PICName           *string `json:"pic_name"`
	PICContact        *string `json:"pic_contact"`
	ReleaseYear       *int    `json:"release_year"`
	CatalogSource     string  `json:"catalog_source"`
	MonitoringEnabled *bool   `json:"monitoring_enabled"`
}

// CSVRowError mencatat detail kegagalan validasi/simpan pada satu baris CSV.
type CSVRowError struct {
	Row     int    `json:"row"`
	Message string `json:"message"`
}

// CSVImportResult adalah ringkasan hasil impor massal layanan dari CSV.
type CSVImportResult struct {
	TotalRows     int           `json:"total_rows"`
	ImportedCount int           `json:"imported_count"`
	FailedCount   int           `json:"failed_count"`
	Errors        []CSVRowError `json:"errors"`
}

// ServiceCatalogService menangani logika bisnis katalog layanan Pemdigi.
type ServiceCatalogService struct {
	store            ServiceStore
	maxCSVRows       int
	cacheInvalidator CacheInvalidator
}

// NewServiceCatalogService membuat ServiceCatalogService.
func NewServiceCatalogService(store ServiceStore) *ServiceCatalogService {
	return &ServiceCatalogService{
		store:      store,
		maxCSVRows: DefaultCSVImportMaxRows,
	}
}

// SetCSVImportMaxRows mengatur batas maksimum jumlah baris data pada ImportCSV.
func (s *ServiceCatalogService) SetCSVImportMaxRows(maxRows int) {
	if maxRows > 0 {
		s.maxCSVRows = maxRows
	}
}

// SetCacheInvalidator menyuntikkan invalidator cache turunan (mis. HygieneService) saat katalog berubah.
func (s *ServiceCatalogService) SetCacheInvalidator(inv CacheInvalidator) {
	s.cacheInvalidator = inv
}

func (s *ServiceCatalogService) invalidateCache() {
	if s.cacheInvalidator != nil {
		s.cacheInvalidator.InvalidateCache()
	}
}

// List mengembalikan katalog layanan dengan pagination, pencarian, dan filter.
func (s *ServiceCatalogService) List(ctx context.Context, filter repository.ServiceFilter) (ServiceListResult, error) {
	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.PerPage < 1 {
		filter.PerPage = 20
	}
	if filter.PerPage > 100 {
		filter.PerPage = 100
	}
	if filter.Category != "" && !isValidCategory(filter.Category) {
		return ServiceListResult{}, fmt.Errorf("%w: kategori tidak valid", ErrValidation)
	}
	if filter.LifecycleStatus != "" && !isValidLifecycleStatus(filter.LifecycleStatus) {
		return ServiceListResult{}, fmt.Errorf("%w: status siklus hidup tidak valid", ErrValidation)
	}
	if filter.HealthStatus != "" && !isValidHealthStatusFilter(filter.HealthStatus) {
		return ServiceListResult{}, fmt.Errorf("%w: filter status kesehatan tidak valid", ErrValidation)
	}

	items, total, err := s.store.List(ctx, filter)
	if err != nil {
		return ServiceListResult{}, err
	}

	totalPages := 0
	if total > 0 {
		totalPages = (total + filter.PerPage - 1) / filter.PerPage
	}

	return ServiceListResult{
		Items: items,
		Meta: PaginationMeta{
			Page:       filter.Page,
			PerPage:    filter.PerPage,
			Total:      total,
			TotalPages: totalPages,
		},
	}, nil
}

// ListForActor mengembalikan katalog layanan dengan pembatasan privasi kontak PIC lintas OPD
// (operator_opd tidak melihat pic_contact milik OPD lain).
func (s *ServiceCatalogService) ListForActor(ctx context.Context, actor auth.Identity, filter repository.ServiceFilter) (ServiceListResult, error) {
	res, err := s.List(ctx, filter)
	if err != nil {
		return ServiceListResult{}, err
	}
	for i := range res.Items {
		res.Items[i] = sanitizeServiceForActor(actor, res.Items[i])
	}
	return res, nil
}

// GetByIDForActor mengambil detail satu layanan dengan masking pic_contact lintas OPD untuk operator_opd.
func (s *ServiceCatalogService) GetByIDForActor(ctx context.Context, actor auth.Identity, id int64) (repository.ServiceRecord, error) {
	item, err := s.GetByID(ctx, id)
	if err != nil {
		return repository.ServiceRecord{}, err
	}
	return sanitizeServiceForActor(actor, item), nil
}

func sanitizeServiceForActor(actor auth.Identity, rec repository.ServiceRecord) repository.ServiceRecord {
	if actor.Role != auth.RoleOperatorOPD {
		return rec
	}
	if actor.OPDName == nil || !strings.EqualFold(strings.TrimSpace(*actor.OPDName), strings.TrimSpace(rec.OPDName)) {
		rec.PICContact = nil
	}
	return rec
}

// ListOPDs mengembalikan daftar OPD unik dari katalog layanan.
func (s *ServiceCatalogService) ListOPDs(ctx context.Context) ([]string, error) {
	return s.store.ListOPDs(ctx)
}

// GetByID mengambil detail satu layanan.
func (s *ServiceCatalogService) GetByID(ctx context.Context, id int64) (repository.ServiceRecord, error) {
	if id <= 0 {
		return repository.ServiceRecord{}, fmt.Errorf("%w: id layanan tidak valid", ErrValidation)
	}
	item, err := s.store.GetByID(ctx, id)
	if err != nil {
		if errors.Is(err, repository.ErrServiceNotFound) {
			return repository.ServiceRecord{}, ErrNotFound
		}
		return repository.ServiceRecord{}, err
	}
	return item, nil
}

// Create menambahkan layanan baru. Operator OPD hanya boleh membuat layanan untuk OPD miliknya.
func (s *ServiceCatalogService) Create(ctx context.Context, actor auth.Identity, payload ServicePayload) (repository.ServiceRecord, error) {
	in, err := normalizeAndValidatePayload(payload)
	if err != nil {
		return repository.ServiceRecord{}, err
	}

	if actor.Role == auth.RoleOperatorOPD {
		if actor.OPDName == nil || !strings.EqualFold(strings.TrimSpace(*actor.OPDName), in.OPDName) {
			return repository.ServiceRecord{}, fmt.Errorf("%w: operator OPD hanya dapat menambah layanan untuk OPD miliknya", ErrForbidden)
		}
	}

	in.CreatedBy = &actor.UserID
	created, err := s.store.Create(ctx, in)
	if err != nil {
		return repository.ServiceRecord{}, err
	}
	s.invalidateCache()
	return created, nil
}

func (s *ServiceCatalogService) lookupServiceOPD(ctx context.Context, id int64) (string, error) {
	if basicStore, ok := s.store.(ServiceBasicLookup); ok {
		basic, err := basicStore.GetBasicByID(ctx, id)
		if err != nil {
			if errors.Is(err, repository.ErrServiceNotFound) {
				return "", ErrNotFound
			}
			return "", err
		}
		return basic.OPDName, nil
	}
	existing, err := s.store.GetByID(ctx, id)
	if err != nil {
		if errors.Is(err, repository.ErrServiceNotFound) {
			return "", ErrNotFound
		}
		return "", err
	}
	return existing.OPDName, nil
}

// Update memperbarui layanan yang sudah ada.
func (s *ServiceCatalogService) Update(ctx context.Context, actor auth.Identity, id int64, payload ServicePayload) (repository.ServiceRecord, error) {
	if id <= 0 {
		return repository.ServiceRecord{}, fmt.Errorf("%w: id layanan tidak valid", ErrValidation)
	}
	existingOPD, err := s.lookupServiceOPD(ctx, id)
	if err != nil {
		return repository.ServiceRecord{}, err
	}

	in, err := normalizeAndValidatePayload(payload)
	if err != nil {
		return repository.ServiceRecord{}, err
	}

	if actor.Role == auth.RoleOperatorOPD {
		if actor.OPDName == nil ||
			!strings.EqualFold(strings.TrimSpace(*actor.OPDName), strings.TrimSpace(existingOPD)) ||
			!strings.EqualFold(strings.TrimSpace(*actor.OPDName), in.OPDName) {
			return repository.ServiceRecord{}, fmt.Errorf("%w: operator OPD hanya dapat mengubah layanan milik OPD-nya", ErrForbidden)
		}
	}

	updated, err := s.store.Update(ctx, id, in)
	if err != nil {
		if errors.Is(err, repository.ErrServiceNotFound) {
			return repository.ServiceRecord{}, ErrNotFound
		}
		return repository.ServiceRecord{}, err
	}
	s.invalidateCache()
	return updated, nil
}

// Archive menonaktifkan/mengarsipkan layanan (soft delete).
func (s *ServiceCatalogService) Archive(ctx context.Context, actor auth.Identity, id int64) (repository.ServiceRecord, error) {
	if id <= 0 {
		return repository.ServiceRecord{}, fmt.Errorf("%w: id layanan tidak valid", ErrValidation)
	}
	existingOPD, err := s.lookupServiceOPD(ctx, id)
	if err != nil {
		return repository.ServiceRecord{}, err
	}

	if actor.Role == auth.RoleOperatorOPD {
		if actor.OPDName == nil || !strings.EqualFold(strings.TrimSpace(*actor.OPDName), strings.TrimSpace(existingOPD)) {
			return repository.ServiceRecord{}, fmt.Errorf("%w: operator OPD hanya dapat mengarsipkan layanan milik OPD-nya", ErrForbidden)
		}
	}

	archived, err := s.store.Archive(ctx, id)
	if err != nil {
		if errors.Is(err, repository.ErrServiceNotFound) {
			return repository.ServiceRecord{}, ErrNotFound
		}
		return repository.ServiceRecord{}, err
	}
	s.invalidateCache()
	return archived, nil
}

// ImportCSV memproses unggahan CSV layanan Pemdigi.
// Sengaja mengizinkan nama & URL duplikat masuk ke database agar dapat diaudit oleh Pilar 2.
func (s *ServiceCatalogService) ImportCSV(ctx context.Context, actor auth.Identity, reader io.Reader) (CSVImportResult, error) {
	if err := ctx.Err(); err != nil {
		return CSVImportResult{}, err
	}

	bufReader := bufio.NewReader(reader)
	delimiter, err := detectCSVDelimiter(bufReader)
	if err != nil {
		if errors.Is(err, io.EOF) {
			return CSVImportResult{}, fmt.Errorf("%w: file CSV kosong", ErrValidation)
		}
		return CSVImportResult{}, fmt.Errorf("%w: gagal membaca header CSV: %v", ErrValidation, err)
	}

	csvReader := csv.NewReader(bufReader)
	csvReader.Comma = delimiter
	csvReader.TrimLeadingSpace = true
	csvReader.FieldsPerRecord = -1

	headers, err := csvReader.Read()
	if err != nil {
		if errors.Is(err, io.EOF) {
			return CSVImportResult{}, fmt.Errorf("%w: file CSV kosong", ErrValidation)
		}
		return CSVImportResult{}, fmt.Errorf("%w: gagal membaca header CSV: %v", ErrValidation, err)
	}

	colIndex := buildHeaderIndex(headers)
	if _, hasName := findCol(colIndex, "name", "nama", "nama_layanan", "nama_aplikasi"); !hasName {
		return CSVImportResult{}, fmt.Errorf("%w: kolom wajib 'name' (atau 'nama' / 'nama_layanan') tidak ditemukan di header CSV", ErrValidation)
	}
	if _, hasOPD := findCol(colIndex, "opd_name", "opd", "nama_opd", "perangkat_daerah"); !hasOPD {
		return CSVImportResult{}, fmt.Errorf("%w: kolom wajib 'opd_name' (atau 'opd' / 'nama_opd') tidak ditemukan di header CSV", ErrValidation)
	}

	maxRows := s.maxCSVRows
	if maxRows <= 0 {
		maxRows = DefaultCSVImportMaxRows
	}

	result := CSVImportResult{
		Errors: make([]CSVRowError, 0),
	}
	validInputs := make([]repository.ServiceInput, 0)

	rowNumber := 1 // baris 1 adalah header
	for {
		if err := ctx.Err(); err != nil {
			return CSVImportResult{}, err
		}
		record, err := csvReader.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		rowNumber++
		if err != nil {
			result.TotalRows++
			if result.TotalRows > maxRows {
				return CSVImportResult{}, fmt.Errorf("%w: maksimal %d baris data per unggahan CSV", ErrCSVRowLimitExceeded, maxRows)
			}
			result.FailedCount++
			result.Errors = append(result.Errors, CSVRowError{Row: rowNumber, Message: "Format baris CSV tidak valid"})
			continue
		}
		if isEmptyRow(record) {
			continue
		}

		result.TotalRows++
		if result.TotalRows > maxRows {
			return CSVImportResult{}, fmt.Errorf("%w: maksimal %d baris data per unggahan CSV", ErrCSVRowLimitExceeded, maxRows)
		}

		payload, parseErr := rowToPayload(record, colIndex)
		if parseErr != nil {
			result.FailedCount++
			result.Errors = append(result.Errors, CSVRowError{Row: rowNumber, Message: parseErr.Error()})
			continue
		}

		in, valErr := normalizeAndValidatePayload(payload)
		if valErr != nil {
			result.FailedCount++
			result.Errors = append(result.Errors, CSVRowError{Row: rowNumber, Message: strings.TrimPrefix(valErr.Error(), ErrValidation.Error()+": ")})
			continue
		}

		in.CreatedBy = &actor.UserID
		validInputs = append(validInputs, in)
	}

	if result.TotalRows == 0 {
		return CSVImportResult{}, fmt.Errorf("%w: file CSV tidak memiliki baris data", ErrValidation)
	}

	if len(validInputs) > 0 {
		if err := ctx.Err(); err != nil {
			return CSVImportResult{}, err
		}
		if batchStore, ok := s.store.(ServiceBatchStore); ok {
			inserted, batchErr := batchStore.CreateBatch(ctx, validInputs)
			if batchErr != nil {
				return CSVImportResult{}, fmt.Errorf("gagal menyimpan batch CSV ke database: %w", batchErr)
			}
			result.ImportedCount = inserted
		} else {
			for _, in := range validInputs {
				if err := ctx.Err(); err != nil {
					return CSVImportResult{}, err
				}
				if _, err := s.store.Create(ctx, in); err != nil {
					result.FailedCount++
					result.Errors = append(result.Errors, CSVRowError{Row: 0, Message: "Gagal menyimpan baris ke database"})
					continue
				}
				result.ImportedCount++
			}
		}
	}
	if result.ImportedCount > 0 {
		s.invalidateCache()
	}
	return result, nil
}

// detectCSVDelimiter memeriksa baris pertama untuk mendeteksi pemisah ';' (Excel locale Indonesia) vs ','.
func detectCSVDelimiter(r *bufio.Reader) (rune, error) {
	peeked, err := r.Peek(4096)
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, bufio.ErrBufferFull) {
		return ',', err
	}
	if len(peeked) == 0 {
		return ',', io.EOF
	}
	line := string(peeked)
	if idx := strings.IndexAny(line, "\r\n"); idx >= 0 {
		line = line[:idx]
	}
	line = strings.TrimPrefix(line, "\ufeff")

	var commas, semicolons int
	inQuotes := false
	for _, ch := range line {
		switch ch {
		case '"':
			inQuotes = !inQuotes
		case ',':
			if !inQuotes {
				commas++
			}
		case ';':
			if !inQuotes {
				semicolons++
			}
		}
	}
	if semicolons > commas {
		return ';', nil
	}
	return ',', nil
}

func normalizeWhitespace(s string) string {
	return strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
}

func normalizeAndValidatePayload(p ServicePayload) (repository.ServiceInput, error) {
	name := normalizeWhitespace(p.Name)
	if name == "" {
		return repository.ServiceInput{}, fmt.Errorf("%w: nama layanan wajib diisi", ErrValidation)
	}
	if utf8.RuneCountInString(name) > 160 {
		return repository.ServiceInput{}, fmt.Errorf("%w: nama layanan maksimal 160 karakter", ErrValidation)
	}

	opdName := normalizeWhitespace(p.OPDName)
	if opdName == "" {
		return repository.ServiceInput{}, fmt.Errorf("%w: nama OPD wajib diisi", ErrValidation)
	}
	if utf8.RuneCountInString(opdName) > 160 {
		return repository.ServiceInput{}, fmt.Errorf("%w: nama OPD maksimal 160 karakter", ErrValidation)
	}

	acronym := trimOptional(p.Acronym)
	if acronym != nil && utf8.RuneCountInString(*acronym) > 40 {
		return repository.ServiceInput{}, fmt.Errorf("%w: akronim maksimal 40 karakter", ErrValidation)
	}

	rawURL := trimOptional(p.URL)
	if rawURL != nil {
		if utf8.RuneCountInString(*rawURL) > 255 {
			return repository.ServiceInput{}, fmt.Errorf("%w: URL maksimal 255 karakter", ErrValidation)
		}
		if err := validateHTTPURL(*rawURL); err != nil {
			return repository.ServiceInput{}, err
		}
	}

	category := normalizeCategory(p.Category)
	if !isValidCategory(category) {
		return repository.ServiceInput{}, fmt.Errorf("%w: kategori harus 'layanan_publik' atau 'administrasi_pemerintahan'", ErrValidation)
	}

	ownership := normalizeOwnership(p.Ownership)
	if !isValidOwnership(ownership) {
		return repository.ServiceInput{}, fmt.Errorf("%w: kepemilikan harus 'lokal_pemkab', 'aplikasi_pusat', atau 'non_web'", ErrValidation)
	}

	accessScope := normalizeAccessScope(p.AccessScope)
	if !isValidAccessScope(accessScope) {
		return repository.ServiceInput{}, fmt.Errorf("%w: lingkup akses harus 'publik', 'intranet', atau 'desktop_mobile'", ErrValidation)
	}

	lifecycle := normalizeLifecycle(p.LifecycleStatus)
	if !isValidLifecycleStatus(lifecycle) {
		return repository.ServiceInput{}, fmt.Errorf("%w: status siklus tidak valid", ErrValidation)
	}

	source := normalizeCatalogSource(p.CatalogSource)
	if !isValidCatalogSource(source) {
		return repository.ServiceInput{}, fmt.Errorf("%w: sumber katalog harus 'pemdigi' atau 'inventaris_internal'", ErrValidation)
	}

	picName := trimOptional(p.PICName)
	if picName != nil && utf8.RuneCountInString(*picName) > 120 {
		return repository.ServiceInput{}, fmt.Errorf("%w: nama PIC maksimal 120 karakter", ErrValidation)
	}

	picContact := trimOptional(p.PICContact)
	if picContact != nil && utf8.RuneCountInString(*picContact) > 120 {
		return repository.ServiceInput{}, fmt.Errorf("%w: kontak PIC maksimal 120 karakter", ErrValidation)
	}

	if p.ReleaseYear != nil && (*p.ReleaseYear < 1990 || *p.ReleaseYear > 2100) {
		return repository.ServiceInput{}, fmt.Errorf("%w: tahun rilis harus di antara 1990 dan 2100", ErrValidation)
	}

	monitoringEnabled := ownership == "lokal_pemkab" && rawURL != nil && lifecycle != "diarsipkan"
	if p.MonitoringEnabled != nil {
		monitoringEnabled = *p.MonitoringEnabled
	}

	return repository.ServiceInput{
		Name:              name,
		Acronym:           acronym,
		URL:               rawURL,
		Description:       strings.TrimSpace(p.Description),
		OPDName:           opdName,
		Category:          category,
		Ownership:         ownership,
		AccessScope:       accessScope,
		LifecycleStatus:   lifecycle,
		PICName:           picName,
		PICContact:        picContact,
		ReleaseYear:       p.ReleaseYear,
		CatalogSource:     source,
		MonitoringEnabled: monitoringEnabled,
	}, nil
}

func validateHTTPURL(raw string) error {
	if strings.ContainsAny(raw, " \t\r\n") {
		return fmt.Errorf("%w: URL tidak boleh mengandung spasi atau karakter kontrol", ErrValidation)
	}
	u, err := url.Parse(raw)
	if err != nil {
		return fmt.Errorf("%w: URL harus diawali http:// atau https:// dan memiliki host valid", ErrValidation)
	}
	scheme := strings.ToLower(u.Scheme)
	if (scheme != "http" && scheme != "https") || strings.TrimSpace(u.Hostname()) == "" {
		return fmt.Errorf("%w: URL harus diawali http:// atau https:// dan memiliki host valid", ErrValidation)
	}
	if u.User != nil {
		return fmt.Errorf("%w: URL tidak boleh mengandung kredensial tertanam (user:pass@)", ErrValidation)
	}
	return nil
}

func isValidHTTPURL(raw string) bool {
	return validateHTTPURL(raw) == nil
}

func trimOptional(s *string) *string {
	if s == nil {
		return nil
	}
	v := strings.TrimSpace(*s)
	if v == "" {
		return nil
	}
	return &v
}

func strPtr(s string) *string {
	v := strings.TrimSpace(s)
	if v == "" {
		return nil
	}
	return &v
}

func buildHeaderIndex(headers []string) map[string]int {
	idx := make(map[string]int, len(headers))
	for i, h := range headers {
		// Hapus UTF-8 BOM bila ada di kolom pertama (umum pada file CSV dari Excel Windows).
		clean := strings.TrimPrefix(strings.TrimSpace(h), "\ufeff")
		clean = strings.ToLower(strings.ReplaceAll(clean, " ", "_"))
		if clean != "" {
			idx[clean] = i
		}
	}
	return idx
}

func findCol(colIndex map[string]int, aliases ...string) (int, bool) {
	for _, a := range aliases {
		if i, ok := colIndex[a]; ok {
			return i, true
		}
	}
	return -1, false
}

func getCell(record []string, colIndex map[string]int, aliases ...string) string {
	i, ok := findCol(colIndex, aliases...)
	if !ok || i >= len(record) {
		return ""
	}
	return strings.TrimSpace(record[i])
}

func isEmptyRow(record []string) bool {
	for _, cell := range record {
		if strings.TrimSpace(cell) != "" {
			return false
		}
	}
	return true
}

func parseReleaseYear(raw string) (int, error) {
	trimmed := strings.TrimSpace(raw)
	if y, err := strconv.Atoi(trimmed); err == nil {
		return y, nil
	}
	dateLayouts := []string{
		"2006-01-02",
		"02/01/2006",
		"02-01-2006",
		"2006/01/02",
		"2/1/2006",
		"2-1-2006",
	}
	for _, layout := range dateLayouts {
		if parsed, err := time.Parse(layout, trimmed); err == nil {
			return parsed.Year(), nil
		}
	}
	return 0, fmt.Errorf("tahun rilis %q bukan angka atau format tanggal valid", raw)
}

func rowToPayload(record []string, colIndex map[string]int) (ServicePayload, error) {
	var releaseYear *int
	if rawYear := getCell(record, colIndex, "release_year", "tahun_rilis", "tahun"); rawYear != "" {
		y, err := parseReleaseYear(rawYear)
		if err != nil {
			return ServicePayload{}, err
		}
		releaseYear = &y
	}

	var monitoring *bool
	if rawMon := strings.ToLower(getCell(record, colIndex, "monitoring_enabled", "pantau")); rawMon != "" {
		switch rawMon {
		case "true", "1", "ya", "yes":
			b := true
			monitoring = &b
		case "false", "0", "tidak", "no":
			b := false
			monitoring = &b
		default:
			return ServicePayload{}, fmt.Errorf("nilai monitoring_enabled %q tidak valid (gunakan true/false)", rawMon)
		}
	}

	return ServicePayload{
		Name:              getCell(record, colIndex, "name", "nama", "nama_layanan", "nama_aplikasi"),
		Acronym:           strPtr(getCell(record, colIndex, "acronym", "akronim", "singkatan")),
		URL:               strPtr(getCell(record, colIndex, "url", "tautan", "alamat_url")),
		Description:       getCell(record, colIndex, "description", "deskripsi"),
		OPDName:           getCell(record, colIndex, "opd_name", "opd", "nama_opd", "perangkat_daerah"),
		Category:          getCell(record, colIndex, "category", "kategori"),
		Ownership:         getCell(record, colIndex, "ownership", "kepemilikan"),
		AccessScope:       getCell(record, colIndex, "access_scope", "akses", "lingkup_akses"),
		LifecycleStatus:   getCell(record, colIndex, "lifecycle_status", "status", "status_siklus"),
		PICName:           strPtr(getCell(record, colIndex, "pic_name", "pic", "nama_pic")),
		PICContact:        strPtr(getCell(record, colIndex, "pic_contact", "kontak_pic")),
		ReleaseYear:       releaseYear,
		CatalogSource:     getCell(record, colIndex, "catalog_source", "sumber", "sumber_katalog"),
		MonitoringEnabled: monitoring,
	}, nil
}

func normalizeCategory(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "layanan_publik", "layanan publik", "publik":
		return "layanan_publik"
	case "administrasi_pemerintahan", "administrasi pemerintahan", "administrasi":
		return "administrasi_pemerintahan"
	default:
		return strings.ToLower(strings.TrimSpace(raw))
	}
}

func normalizeOwnership(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "lokal_pemkab", "lokal pemkab", "lokal":
		return "lokal_pemkab"
	case "aplikasi_pusat", "aplikasi pusat", "pusat":
		return "aplikasi_pusat"
	case "non_web", "non-web", "non web":
		return "non_web"
	default:
		return strings.ToLower(strings.TrimSpace(raw))
	}
}

func normalizeAccessScope(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "publik", "public":
		return "publik"
	case "intranet", "internal":
		return "intranet"
	case "desktop_mobile", "desktop/mobile", "mobile", "desktop":
		return "desktop_mobile"
	default:
		return strings.ToLower(strings.TrimSpace(raw))
	}
}

func normalizeLifecycle(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "aktif", "active":
		return "aktif"
	case "perlu_evaluasi", "perlu evaluasi":
		return "perlu_evaluasi"
	case "kaji_konsolidasi", "kaji konsolidasi":
		return "kaji_konsolidasi"
	case "diarsipkan", "arsip", "archived":
		return "diarsipkan"
	default:
		return strings.ToLower(strings.TrimSpace(raw))
	}
}

func normalizeCatalogSource(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "pemdigi":
		return "pemdigi"
	case "inventaris_internal", "inventaris internal", "internal":
		return "inventaris_internal"
	default:
		return strings.ToLower(strings.TrimSpace(raw))
	}
}

func isValidCategory(v string) bool {
	return v == "layanan_publik" || v == "administrasi_pemerintahan"
}

func isValidOwnership(v string) bool {
	return v == "lokal_pemkab" || v == "aplikasi_pusat" || v == "non_web"
}

func isValidAccessScope(v string) bool {
	return v == "publik" || v == "intranet" || v == "desktop_mobile"
}

func isValidLifecycleStatus(v string) bool {
	return v == "aktif" || v == "perlu_evaluasi" || v == "kaji_konsolidasi" || v == "diarsipkan"
}

func isValidCatalogSource(v string) bool {
	return v == "pemdigi" || v == "inventaris_internal"
}

func isValidHealthStatusFilter(v string) bool {
	switch v {
	case "up", "degraded", "down", "down_or_error", "anomaly", "error", "skipped", "unchecked", "ssl_critical":
		return true
	default:
		return false
	}
}
