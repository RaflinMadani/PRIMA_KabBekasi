package httpx

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type testErrorEnvelope struct {
	Success bool `json:"success"`
	Error   struct {
		Code      string `json:"code"`
		Message   string `json:"message"`
		RequestID string `json:"request_id"`
	} `json:"error"`
}

func TestError_SanitizesTechnicalMessages(t *testing.T) {
	cases := []struct {
		name       string
		status     int
		code       string
		rawMessage string
		forbidden  []string
	}{
		{
			name:       "SQLSTATE leak on 500",
			status:     http.StatusInternalServerError,
			code:       CodeInternal,
			rawMessage: `ERROR: duplicate key value violates unique constraint (SQLSTATE 23505)`,
			forbidden:  []string{"SQLSTATE", "duplicate key"},
		},
		{
			name:       "pgx error leak on 500",
			status:     http.StatusInternalServerError,
			code:       CodeInternal,
			rawMessage: `pgx: connection refused dial tcp 127.0.0.1:5432`,
			forbidden:  []string{"pgx", "dial tcp", "connection refused"},
		},
		{
			name:       "json unmarshal leak on 400",
			status:     http.StatusBadRequest,
			code:       CodeBadRequest,
			rawMessage: `json: cannot unmarshal string into Go struct field Payload.id of type int64`,
			forbidden:  []string{"json:", "unmarshal", "struct field"},
		},
		{
			name:       "context deadline exceeded on 500",
			status:     http.StatusInternalServerError,
			code:       CodeInternal,
			rawMessage: `context deadline exceeded`,
			forbidden:  []string{"context deadline"},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			Error(rec, tc.status, tc.code, tc.rawMessage)

			if rec.Code != tc.status {
				t.Fatalf("status diharapkan %d, dapat %d", tc.status, rec.Code)
			}

			var env testErrorEnvelope
			if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
				t.Fatalf("response bukan JSON valid: %v", err)
			}
			if env.Success {
				t.Fatalf("expected success=false")
			}
			if strings.TrimSpace(env.Error.Message) == "" {
				t.Fatalf("pesan error ramah tidak boleh kosong")
			}
			lower := strings.ToLower(env.Error.Message)
			for _, bad := range tc.forbidden {
				if strings.Contains(lower, strings.ToLower(bad)) {
					t.Fatalf("pesan error membocorkan istilah teknis %q: %q", bad, env.Error.Message)
				}
			}
		})
	}
}

func TestError_PreservesClearBusinessValidationMessages(t *testing.T) {
	messages := []string{
		"kata sandi minimal 12 karakter",
		"email wajib menggunakan domain @bekasikab.go.id atau @gmail.com",
		"Username atau password salah",
		"ID tiket tidak valid",
	}

	for _, msg := range messages {
		rec := httptest.NewRecorder()
		Error(rec, http.StatusUnprocessableEntity, CodeValidation, msg)

		var env testErrorEnvelope
		if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
			t.Fatalf("response bukan JSON valid: %v", err)
		}
		if env.Error.Message != msg {
			t.Fatalf("pesan validasi berubah: diharapkan %q, dapat %q", msg, env.Error.Message)
		}
	}
}

func TestDecodeJSON_HandlesMalformedAndOversizedPayloads(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))

	t.Run("invalid JSON returns friendly 400 without technical details", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/test", strings.NewReader(`{"id": "bukan-angka"}`))
		rec := httptest.NewRecorder()

		var dst struct {
			ID int64 `json:"id"`
		}
		if ok := DecodeJSON(rec, req, 1024, &dst, logger); ok {
			t.Fatalf("expected DecodeJSON to return false")
		}
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400, got %d", rec.Code)
		}

		var env testErrorEnvelope
		if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
			t.Fatalf("invalid JSON response: %v", err)
		}
		if env.Error.Message != DefaultInvalidJSONMessage {
			t.Fatalf("expected %q, got %q", DefaultInvalidJSONMessage, env.Error.Message)
		}
		if strings.Contains(strings.ToLower(env.Error.Message), "unmarshal") {
			t.Fatalf("pesan tidak boleh membocorkan kata unmarshal: %q", env.Error.Message)
		}
	})

	t.Run("oversized payload returns friendly 413", func(t *testing.T) {
		huge := `{"name":"` + strings.Repeat("a", 200) + `"}`
		req := httptest.NewRequest(http.MethodPost, "/api/v1/test", strings.NewReader(huge))
		rec := httptest.NewRecorder()

		var dst struct {
			Name string `json:"name"`
		}
		if ok := DecodeJSON(rec, req, 64, &dst, logger); ok {
			t.Fatalf("expected DecodeJSON to return false for oversized payload")
		}
		if rec.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("expected 413, got %d", rec.Code)
		}

		var env testErrorEnvelope
		if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
			t.Fatalf("invalid JSON response: %v", err)
		}
		if env.Error.Code != CodePayloadTooLarge {
			t.Fatalf("expected code %q, got %q", CodePayloadTooLarge, env.Error.Code)
		}
		if env.Error.Message != DefaultPayloadTooLargeMessage {
			t.Fatalf("expected %q, got %q", DefaultPayloadTooLargeMessage, env.Error.Message)
		}
	})
}
