package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

type failingTicketManagerStub struct {
	stubTicketManager
	getErr    error
	createErr error
}

func (s *failingTicketManagerStub) GetByID(_ context.Context, _ auth.Identity, _ int64) (repository.TicketDetail, error) {
	return repository.TicketDetail{}, s.getErr
}

func (s *failingTicketManagerStub) Create(_ context.Context, _ auth.Identity, _ service.CreateTicketPayload) (repository.TicketDetail, error) {
	return repository.TicketDetail{}, s.createErr
}

func TestTicketHandler_FriendlyErrorsWithoutTechnicalLeaks(t *testing.T) {
	var logBuf bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logBuf, nil))

	t.Run("malformed JSON returns friendly 400 and logs detail", func(t *testing.T) {
		h := NewTicketHandler(&failingTicketManagerStub{}, logger)
		req := httptest.NewRequest(http.MethodPost, "/api/v1/tickets", strings.NewReader(`{"service_id":"abc"}`))
		req = req.WithContext(auth.WithIdentity(req.Context(), auth.Identity{
			UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo,
		}))
		rec := httptest.NewRecorder()

		h.Create(rec, req)

		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400, got %d", rec.Code)
		}
		var parsed struct {
			Error struct {
				Code    string `json:"code"`
				Message string `json:"message"`
			} `json:"error"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
			t.Fatalf("response bukan JSON valid: %v", err)
		}
		if parsed.Error.Message != httpx.DefaultInvalidJSONMessage {
			t.Fatalf("expected %q, got %q", httpx.DefaultInvalidJSONMessage, parsed.Error.Message)
		}
		if strings.Contains(strings.ToLower(parsed.Error.Message), "unmarshal") {
			t.Fatalf("response membocorkan error unmarshal: %q", parsed.Error.Message)
		}
	})

	t.Run("invalid ID param returns friendly 400 without strconv leak", func(t *testing.T) {
		h := NewTicketHandler(&failingTicketManagerStub{}, slog.New(slog.NewTextHandler(io.Discard, nil)))
		r := chi.NewRouter()
		r.Get("/api/v1/tickets/{id}", h.Get)

		req := httptest.NewRequest(http.MethodGet, "/api/v1/tickets/bukan-angka", nil)
		req = req.WithContext(auth.WithIdentity(req.Context(), auth.Identity{
			UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo,
		}))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400, got %d", rec.Code)
		}
		var parsed struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
			t.Fatalf("response bukan JSON valid: %v", err)
		}
		if parsed.Error.Message != "ID tiket tidak valid" {
			t.Fatalf("expected %q, got %q", "ID tiket tidak valid", parsed.Error.Message)
		}
		if strings.Contains(strings.ToLower(parsed.Error.Message), "strconv") {
			t.Fatalf("response membocorkan strconv: %q", parsed.Error.Message)
		}
	})

	t.Run("internal database SQLSTATE error returns friendly 500 and logs raw error", func(t *testing.T) {
		logBuf.Reset()
		dbErr := errors.New(`ERROR: relation "tickets" does not exist (SQLSTATE 42P01)`)
		h := NewTicketHandler(&failingTicketManagerStub{getErr: dbErr}, logger)
		r := chi.NewRouter()
		r.Get("/api/v1/tickets/{id}", h.Get)

		req := httptest.NewRequest(http.MethodGet, "/api/v1/tickets/42", nil)
		req = req.WithContext(auth.WithIdentity(req.Context(), auth.Identity{
			UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo,
		}))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		if rec.Code != http.StatusInternalServerError {
			t.Fatalf("expected 500, got %d", rec.Code)
		}
		var parsed struct {
			Error struct {
				Code    string `json:"code"`
				Message string `json:"message"`
			} `json:"error"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
			t.Fatalf("response bukan JSON valid: %v", err)
		}
		if parsed.Error.Message != httpx.DefaultInternalErrorMessage {
			t.Fatalf("expected %q, got %q", httpx.DefaultInternalErrorMessage, parsed.Error.Message)
		}
		if strings.Contains(strings.ToLower(parsed.Error.Message), "sqlstate") {
			t.Fatalf("response membocorkan SQLSTATE: %q", parsed.Error.Message)
		}
		if !strings.Contains(logBuf.String(), "SQLSTATE 42P01") {
			t.Fatalf("detail SQLSTATE harus tercatat di slog, log=%q", logBuf.String())
		}
	})
}
