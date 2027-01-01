package middleware

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
)

func TestRecoverer_ReturnsFriendlyJSONWithoutLeakingPanicDetails(t *testing.T) {
	var logBuf bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logBuf, nil))

	h := chimw.RequestID(Logging(logger)(Recoverer(logger)(http.HandlerFunc(func(_ http.ResponseWriter, _ *http.Request) {
		panic("runtime error: invalid memory address or nil pointer dereference (SQLSTATE 42P01)")
	}))))

	req := httptest.NewRequest(http.MethodGet, "/api/v1/panic-check", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500, got %d", rec.Code)
	}

	var body struct {
		Success bool `json:"success"`
		Error   struct {
			Code      string `json:"code"`
			Message   string `json:"message"`
			RequestID string `json:"request_id"`
		} `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("response bukan JSON valid: %v", err)
	}
	if body.Success {
		t.Fatalf("expected success=false")
	}
	if body.Error.Code != httpx.CodeInternal {
		t.Fatalf("expected code %q, got %q", httpx.CodeInternal, body.Error.Code)
	}
	if body.Error.Message != httpx.DefaultInternalErrorMessage {
		t.Fatalf("expected friendly message %q, got %q", httpx.DefaultInternalErrorMessage, body.Error.Message)
	}
	if body.Error.RequestID == "" {
		t.Fatalf("expected non-empty request_id on 500 response")
	}
	lower := strings.ToLower(body.Error.Message)
	for _, forbidden := range []string{"runtime error", "nil pointer", "sqlstate", "panic"} {
		if strings.Contains(lower, forbidden) {
			t.Fatalf("panic detail leaked to client: %q", body.Error.Message)
		}
	}
	if !strings.Contains(logBuf.String(), "SQLSTATE 42P01") {
		t.Fatalf("detail panic seharusnya tetap dicatat di slog, log=%q", logBuf.String())
	}
}
