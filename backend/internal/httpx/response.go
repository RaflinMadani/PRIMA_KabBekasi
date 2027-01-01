// Package httpx berisi helper response JSON standar untuk seluruh endpoint API.
//
//	Sukses: { "success": true,  "message": "...", "data": ..., "meta": ... }
//	Gagal : { "success": false, "error": { "code": "...", "message": "..." } }
package httpx

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	chimw "github.com/go-chi/chi/v5/middleware"
)

// Kode error standar. Klien boleh bergantung pada nilai-nilai ini.
const (
	CodeBadRequest          = "BAD_REQUEST"
	CodeValidation          = "VALIDATION_ERROR"
	CodeUnauthorized        = "UNAUTHORIZED"
	CodeForbidden           = "FORBIDDEN"
	CodeNotFound            = "NOT_FOUND"
	CodeConflict            = "CONFLICT"
	CodeTooManyRequests     = "TOO_MANY_REQUESTS"
	CodeMethodNotAllowed       = "METHOD_NOT_ALLOWED"
	CodeUnsupportedMediaType   = "UNSUPPORTED_MEDIA_TYPE"
	CodePayloadTooLarge        = "PAYLOAD_TOO_LARGE"
	CodePasswordChangeRequired = "PASSWORD_CHANGE_REQUIRED"
	CodeNotImplemented         = "NOT_IMPLEMENTED"
	CodeBadGateway          = "BAD_GATEWAY"
	CodeDatabaseUnavailable = "DATABASE_UNAVAILABLE"
	CodeInternal            = "INTERNAL_ERROR"
)

type successBody struct {
	Success bool   `json:"success"`
	Message string `json:"message"`
	Data    any    `json:"data"`
	Meta    any    `json:"meta"`
}

type errorDetail struct {
	Code      string `json:"code"`
	Message   string `json:"message"`
	RequestID string `json:"request_id,omitempty"`
	Details   any    `json:"details,omitempty"`
}

type errorBody struct {
	Success bool        `json:"success"`
	Error   errorDetail `json:"error"`
}

// OK menulis response sukses. meta boleh nil.
func OK(w http.ResponseWriter, status int, message string, data, meta any) {
	writeJSON(w, status, successBody{Success: true, Message: message, Data: data, Meta: meta})
}

// Pesan standar ramah pengguna untuk kondisi error umum.
const (
	DefaultBadRequestMessage = "Permintaan tidak dapat diproses. Periksa kembali data yang Anda masukkan."
	DefaultInvalidJSONMessage = "Format data yang dikirim tidak valid."
	DefaultPayloadTooLargeMessage = "Ukuran data atau berkas yang dikirim terlalu besar."
	DefaultInternalErrorMessage = "Terjadi gangguan sementara pada sistem. Silakan coba lagi beberapa saat lagi."
)

var technicalErrorMarkers = []string{
	"sqlstate",
	"pq:",
	"pgx",
	"json:",
	"cannot unmarshal",
	"invalid character",
	"unexpected eof",
	"runtime error",
	"nil pointer",
	"dial tcp",
	"connection refused",
	"broken pipe",
	"context deadline exceeded",
	"context canceled",
}

// IsTechnicalMessage mendeteksi pola pesan error internal/teknis agar tidak pernah bocor ke klien.
func IsTechnicalMessage(message string) bool {
	trimmed := strings.TrimSpace(message)
	if trimmed == "" {
		return true
	}
	lower := strings.ToLower(trimmed)
	for _, marker := range technicalErrorMarkers {
		if strings.Contains(lower, marker) {
			return true
		}
	}
	return false
}

func defaultFriendlyMessageForStatus(status int) string {
	switch {
	case status >= 500:
		return DefaultInternalErrorMessage
	case status == http.StatusBadRequest:
		return DefaultBadRequestMessage
	case status == http.StatusUnauthorized:
		return "Sesi Anda telah berakhir. Silakan masuk kembali."
	case status == http.StatusForbidden:
		return "Anda tidak memiliki izin untuk mengakses fitur atau melakukan tindakan ini."
	case status == http.StatusNotFound:
		return "Data yang Anda cari tidak ditemukan atau mungkin sudah dihapus."
	case status == http.StatusConflict:
		return "Data tidak dapat disimpan karena bertabrakan dengan data yang sudah ada."
	case status == http.StatusRequestEntityTooLarge:
		return DefaultPayloadTooLargeMessage
	case status == http.StatusUnprocessableEntity:
		return "Beberapa isian belum sesuai ketentuan. Periksa kembali formulir Anda."
	case status == http.StatusTooManyRequests:
		return "Terlalu banyak percobaan dalam waktu singkat. Mohon tunggu sebentar lalu coba lagi."
	default:
		return DefaultBadRequestMessage
	}
}

func sanitizeClientMessage(status int, message string) string {
	if IsTechnicalMessage(message) {
		slog.Warn("pesan error teknis dicegah bocor ke klien", "status", status, "raw_message", message)
		return defaultFriendlyMessageForStatus(status)
	}
	return strings.TrimSpace(message)
}

// DecodeJSON membaca dan mem-parsing body JSON dengan batas ukuran maxBytes.
// Error parsing/ukuran dicatat via slog dan klien selalu menerima pesan ramah pengguna.
func DecodeJSON(w http.ResponseWriter, r *http.Request, maxBytes int64, dst any, logger *slog.Logger) bool {
	if logger == nil {
		logger = slog.Default()
	}
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBytes)).Decode(dst)
	if err == nil {
		return true
	}

	reqID := chimw.GetReqID(r.Context())
	var maxBytesErr *http.MaxBytesError
	if errors.As(err, &maxBytesErr) {
		logger.Warn("ukuran payload JSON melebihi batas",
			"request_id", reqID,
			"max_bytes", maxBytes,
			"error", err,
		)
		Error(w, http.StatusRequestEntityTooLarge, CodePayloadTooLarge, DefaultPayloadTooLargeMessage)
		return false
	}

	logger.Warn("gagal mem-parsing payload JSON permintaan",
		"request_id", reqID,
		"error", err,
	)
	Error(w, http.StatusBadRequest, CodeBadRequest, DefaultInvalidJSONMessage)
	return false
}

// Error menulis response gagal. message otomatis disaring agar tidak pernah
// membocorkan pesan error internal / driver database ke pengguna akhir.
func Error(w http.ResponseWriter, status int, code, message string) {
	reqID := w.Header().Get("X-Request-Id")
	safeMsg := sanitizeClientMessage(status, message)
	writeJSON(w, status, errorBody{Success: false, Error: errorDetail{Code: code, Message: safeMsg, RequestID: reqID}})
}

// ErrorWithDetails menulis response gagal disertai metadata terstruktur yang aman untuk klien
// (misalnya ID tiket aktif yang sudah ada pada HTTP 409 Conflict).
func ErrorWithDetails(w http.ResponseWriter, status int, code, message string, details any) {
	reqID := w.Header().Get("X-Request-Id")
	safeMsg := sanitizeClientMessage(status, message)
	writeJSON(w, status, errorBody{Success: false, Error: errorDetail{Code: code, Message: safeMsg, RequestID: reqID, Details: details}})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	payload, err := json.Marshal(body)
	if err != nil {
		slog.Error("gagal encode response JSON", "error", err)
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"success":false,"error":{"code":"INTERNAL_ERROR","message":"` + DefaultInternalErrorMessage + `"}}`))
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(payload)
}
