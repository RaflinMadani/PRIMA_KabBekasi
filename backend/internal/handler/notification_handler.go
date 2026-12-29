package handler

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/notifier"
)

// NotificationHandler menangani endpoint administrasi notifikasi (mis. Telegram).
type NotificationHandler struct {
	notifier notifier.Notifier
	logger   *slog.Logger
}

// NewNotificationHandler membuat NotificationHandler dengan fallback NoopNotifier bila nil.
func NewNotificationHandler(n notifier.Notifier, logger *slog.Logger) *NotificationHandler {
	if n == nil {
		n = notifier.NewNoopNotifier(false, "", 30, 14)
	}
	if logger == nil {
		logger = slog.Default()
	}
	return &NotificationHandler{
		notifier: n,
		logger:   logger,
	}
}

// GetTelegramStatus menangani GET /api/v1/notifications/telegram/status (khusus admin_kominfo).
func (h *NotificationHandler) GetTelegramStatus(w http.ResponseWriter, _ *http.Request) {
	httpx.OK(w, http.StatusOK, "Status notifikasi Telegram berhasil diambil", h.notifier.Status(), nil)
}

// SendTelegramTest menangani POST /api/v1/notifications/telegram/test (khusus admin_kominfo).
func (h *NotificationHandler) SendTelegramTest(w http.ResponseWriter, r *http.Request) {
	actorName := "Admin Kominfo"
	if id, ok := auth.FromContext(r.Context()); ok && id.Username != "" {
		actorName = id.Username
	}

	if err := h.notifier.SendTest(r.Context(), actorName); err != nil {
		if errors.Is(err, notifier.ErrTelegramDisabled) {
			httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, "Notifikasi Telegram sedang nonaktif. Aktifkan TELEGRAM_ENABLED=true terlebih dahulu.")
			return
		}
		h.logger.Warn("uji kirim notifikasi Telegram gagal", "error", err.Error())
		httpx.Error(w, http.StatusBadGateway, httpx.CodeBadGateway, "Gagal mengirim pesan uji ke Telegram. Periksa koneksi jaringan dan konfigurasi bot.")
		return
	}

	httpx.OK(w, http.StatusOK, "Pesan uji Telegram berhasil dikirim", map[string]any{"sent": true}, nil)
}
