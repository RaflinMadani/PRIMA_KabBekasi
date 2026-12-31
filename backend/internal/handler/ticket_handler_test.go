package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

type stubTicketManager struct {
	createErr error
}

func (s *stubTicketManager) List(_ context.Context, _ auth.Identity, _ repository.TicketFilter) (service.TicketListResult, error) {
	return service.TicketListResult{}, nil
}
func (s *stubTicketManager) ListAssignees(_ context.Context, _ auth.Identity) ([]repository.AssigneeOption, error) {
	return nil, nil
}
func (s *stubTicketManager) GetByID(_ context.Context, _ auth.Identity, _ int64) (repository.TicketDetail, error) {
	return repository.TicketDetail{}, nil
}
func (s *stubTicketManager) Create(_ context.Context, _ auth.Identity, _ service.CreateTicketPayload) (repository.TicketDetail, error) {
	return repository.TicketDetail{}, s.createErr
}
func (s *stubTicketManager) UpdateStatus(_ context.Context, _ auth.Identity, _ int64, _ service.UpdateTicketStatusPayload) (repository.TicketDetail, error) {
	return repository.TicketDetail{}, nil
}
func (s *stubTicketManager) AddComment(_ context.Context, _ auth.Identity, _ int64, _ service.TicketCommentPayload) (repository.TicketLogRecord, error) {
	return repository.TicketLogRecord{}, nil
}

func TestTicketHandler_CreateReturns409ConflictWithExistingTicketID(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	h := NewTicketHandler(&stubTicketManager{
		createErr: &repository.DuplicateActiveTicketError{
			ExistingTicketID:     42,
			ExistingTicketCode:   "INC-2026-0042",
			ExistingTicketStatus: "in_progress",
		},
	}, logger)

	body := strings.NewReader(`{"service_id":10,"title":"SSL Kritis","category":"ssl"}`)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/tickets", body)
	req = req.WithContext(auth.WithIdentity(req.Context(), auth.Identity{
		UserID:   1,
		Username: "admin",
		Role:     auth.RoleAdminKominfo,
	}))
	rr := httptest.NewRecorder()

	h.Create(rr, req)

	if rr.Code != http.StatusConflict {
		t.Fatalf("status HTTP diharapkan 409, dapat %d (%s)", rr.Code, rr.Body.String())
	}

	var parsed struct {
		Success bool `json:"success"`
		Error   struct {
			Code    string         `json:"code"`
			Message string         `json:"message"`
			Details map[string]any `json:"details"`
		} `json:"error"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("gagal decode response 409: %v", err)
	}
	if parsed.Success || parsed.Error.Code != "CONFLICT" {
		t.Fatalf("envelope error tidak sesuai: %+v", parsed)
	}
	if parsed.Error.Message != repository.ErrMsgDuplicateActiveTicket {
		t.Fatalf("pesan conflict diharapkan %q, dapat %q", repository.ErrMsgDuplicateActiveTicket, parsed.Error.Message)
	}
	if gotID, ok := parsed.Error.Details["existing_ticket_id"].(float64); !ok || int64(gotID) != 42 {
		t.Fatalf("existing_ticket_id diharapkan 42, dapat %+v", parsed.Error.Details)
	}
	if gotCode, _ := parsed.Error.Details["existing_ticket_code"].(string); gotCode != "INC-2026-0042" {
		t.Fatalf("existing_ticket_code diharapkan INC-2026-0042, dapat %q", gotCode)
	}
}

func TestTicketHandler_CreateReturns409OnPgUniqueViolation23505(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	h := NewTicketHandler(&stubTicketManager{
		createErr: &pgconn.PgError{
			Code:           "23505",
			ConstraintName: "uq_tickets_active_service_category",
			Message:        `duplicate key value violates unique constraint "uq_tickets_active_service_category"`,
		},
	}, logger)

	body := strings.NewReader(`{"service_id":10,"title":"SSL Kritis","category":"ssl"}`)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/tickets", body)
	req = req.WithContext(auth.WithIdentity(req.Context(), auth.Identity{
		UserID:   1,
		Username: "admin",
		Role:     auth.RoleAdminKominfo,
	}))
	rr := httptest.NewRecorder()

	h.Create(rr, req)

	if rr.Code != http.StatusConflict {
		t.Fatalf("status HTTP diharapkan 409, dapat %d (%s)", rr.Code, rr.Body.String())
	}

	var parsed struct {
		Success bool `json:"success"`
		Error   struct {
			Code    string         `json:"code"`
			Message string         `json:"message"`
			Details map[string]any `json:"details"`
		} `json:"error"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("gagal decode response 409: %v", err)
	}
	if parsed.Success || parsed.Error.Code != "CONFLICT" {
		t.Fatalf("envelope error tidak sesuai: %+v", parsed)
	}
	if parsed.Error.Message != repository.ErrMsgDuplicateActiveTicket {
		t.Fatalf("pesan conflict diharapkan %q, dapat %q", repository.ErrMsgDuplicateActiveTicket, parsed.Error.Message)
	}
}

type stubReportManager struct{}

func (s *stubReportManager) StreamServicesCSV(_ context.Context, _ auth.Identity, _ repository.ServiceFilter, w io.Writer, beforeWrite func(filename string)) error {
	if beforeWrite != nil {
		beforeWrite("prima-services-20260415.csv")
	}
	_, err := w.Write(append([]byte{0xEF, 0xBB, 0xBF}, []byte("ID,Nama\n1,PPDB\n")...))
	return err
}
func (s *stubReportManager) StreamSimilarityCSV(_ context.Context, _ auth.Identity, _ repository.SimilarityPairFilter, _ io.Writer, _ func(filename string)) error {
	return service.ErrForbidden
}
func (s *stubReportManager) StreamTicketsCSV(_ context.Context, _ auth.Identity, _ repository.TicketFilter, _ io.Writer, beforeWrite func(filename string)) error {
	if beforeWrite != nil {
		beforeWrite("prima-tickets-20260415.csv")
	}
	return nil
}
func (s *stubReportManager) ExportTicketsJSON(_ context.Context, _ auth.Identity, _ repository.TicketFilter) (service.TicketsJSONReportResult, error) {
	return service.TicketsJSONReportResult{Items: []repository.TicketRecord{}}, nil
}

func TestReportHandler_ServicesCSVHeadersAndBOM(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	h := NewReportHandler(&stubReportManager{}, logger)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/reports/services.csv", nil)
	req = req.WithContext(auth.WithIdentity(req.Context(), auth.Identity{
		UserID:   1,
		Username: "admin",
		Role:     auth.RoleAdminKominfo,
	}))
	rr := httptest.NewRecorder()

	h.ServicesCSV(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status HTTP diharapkan 200, dapat %d", rr.Code)
	}
	if ct := rr.Header().Get("Content-Type"); ct != "text/csv; charset=utf-8" {
		t.Fatalf("Content-Type tidak sesuai: %q", ct)
	}
	if cd := rr.Header().Get("Content-Disposition"); !strings.Contains(cd, `filename="prima-services-20260415.csv"`) {
		t.Fatalf("Content-Disposition tidak sesuai: %q", cd)
	}
	if !bytes.HasPrefix(rr.Body.Bytes(), []byte{0xEF, 0xBB, 0xBF}) {
		t.Fatalf("body CSV wajib diawali UTF-8 BOM")
	}
}
