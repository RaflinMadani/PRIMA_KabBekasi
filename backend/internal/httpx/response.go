// Package httpx berisi helper response JSON standar untuk seluruh endpoint API.
//
//	Sukses: { "success": true,  "message": "...", "data": ..., "meta": ... }
//	Gagal : { "success": false, "error": { "code": "...", "message": "..." } }
package httpx

import (
	"encoding/json"
	"log/slog"
	"net/http"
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

// Error menulis response gagal. message harus aman ditampilkan ke pengguna
// (jangan pernah memasukkan pesan error internal / driver database).
func Error(w http.ResponseWriter, status int, code, message string) {
	reqID := w.Header().Get("X-Request-Id")
	writeJSON(w, status, errorBody{Success: false, Error: errorDetail{Code: code, Message: message, RequestID: reqID}})
}

// ErrorWithDetails menulis response gagal disertai metadata terstruktur yang aman untuk klien
// (misalnya ID tiket aktif yang sudah ada pada HTTP 409 Conflict).
func ErrorWithDetails(w http.ResponseWriter, status int, code, message string, details any) {
	reqID := w.Header().Get("X-Request-Id")
	writeJSON(w, status, errorBody{Success: false, Error: errorDetail{Code: code, Message: message, RequestID: reqID, Details: details}})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	payload, err := json.Marshal(body)
	if err != nil {
		slog.Error("gagal encode response JSON", "error", err)
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"success":false,"error":{"code":"INTERNAL_ERROR","message":"Terjadi kesalahan pada server"}}`))
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(payload)
}
