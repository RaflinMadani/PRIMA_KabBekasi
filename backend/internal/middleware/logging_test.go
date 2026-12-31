package middleware

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
)

func TestLoggingPropagatesXRequestIDAndErrorEnvelope(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))

	h := chimw.RequestID(Logging(logger)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan pada server")
	})))

	req := httptest.NewRequest(http.MethodGet, "/api/v1/test-error", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	headerID := rec.Header().Get("X-Request-Id")
	if headerID == "" {
		t.Fatalf("expected non-empty X-Request-Id response header")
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
		t.Fatalf("gagal decode JSON response: %v", err)
	}
	if body.Success {
		t.Fatalf("expected success=false")
	}
	if body.Error.RequestID != headerID {
		t.Fatalf("expected error.request_id=%q to match header %q", body.Error.RequestID, headerID)
	}
}
