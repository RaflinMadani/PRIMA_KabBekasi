// Package notifier menyediakan abstraksi dan implementasi pengiriman notifikasi
// insiden kesehatan layanan dan eskalasi tiket (mis. melalui Telegram Bot API).
package notifier

import (
	"context"
	"errors"
	"time"
)

var (
	// ErrTelegramDisabled dikembalikan ketika pengiriman uji dilakukan saat Telegram nonaktif.
	ErrTelegramDisabled = errors.New("notifikasi Telegram sedang nonaktif")

	// ErrTelegramDelivery dikembalikan ketika pengiriman ke Telegram Bot API gagal.
	ErrTelegramDelivery = errors.New("gagal mengirim notifikasi ke Telegram")
)

// HealthEventKind mengklasifikasikan jenis notifikasi dari Pilar 1 (Monitoring).
type HealthEventKind string

const (
	HealthEventDown       HealthEventKind = "down"
	HealthEventAnomaly    HealthEventKind = "anomaly"
	HealthEventRecovery   HealthEventKind = "recovery"
	HealthEventSSLWarning HealthEventKind = "ssl_warning"
)

// TicketEventKind mengklasifikasikan jenis notifikasi dari Pilar 4 (Tiket).
type TicketEventKind string

const (
	TicketEventCreated   TicketEventKind = "created"
	TicketEventEscalated TicketEventKind = "escalated"
	TicketEventResolved  TicketEventKind = "resolved"
)

// HealthAlertEvent berisi metadata kejadian health check untuk dikirim sebagai notifikasi.
type HealthAlertEvent struct {
	Kind             HealthEventKind
	ServiceID        int64
	ServiceName      string
	OPDName          string
	URL              string
	PreviousStatus   string
	CurrentStatus    string
	HTTPStatusCode   *int
	LatencyMs        *int
	ErrorMessage     string
	AnomalyFlags     []string
	SSLDaysRemaining *int
	SSLExpiresAt     *time.Time
	CheckedAt        time.Time
	TriggerSource    string
}

// TicketAlertEvent berisi metadata kejadian tiket insiden untuk dikirim sebagai notifikasi.
type TicketAlertEvent struct {
	Kind             TicketEventKind
	TicketID         int64
	TicketCode       string
	ServiceID        int64
	ServiceName      string
	OPDName          string
	Title            string
	Category         string
	Priority         string
	Status           string
	EscalationTarget string
	ActorName        string
	Note             string
	OccurredAt       time.Time
}

// TelegramStatus adalah ringkasan status konfigurasi Telegram yang aman dikembalikan ke API admin.
type TelegramStatus struct {
	Enabled         bool   `json:"enabled"`
	Configured      bool   `json:"configured"`
	ChatIDMasked    string `json:"chat_id_masked"`
	CooldownMinutes int    `json:"cooldown_minutes"`
	SSLWarnDays     int    `json:"ssl_warn_days"`
}

// Notifier adalah kontrak minimal pengiriman notifikasi bagi service dan handler layer.
type Notifier interface {
	NotifyHealthEvent(event HealthAlertEvent)
	NotifyTicketEvent(event TicketAlertEvent)
	SendTest(ctx context.Context, actorName string) error
	Status() TelegramStatus
	Wait()
}

// NoopNotifier adalah implementasi aman saat TELEGRAM_ENABLED=false atau sebagai fallback nil.
type NoopNotifier struct {
	configured      bool
	chatIDMasked    string
	cooldownMinutes int
	sslWarnDays     int
}

// NewNoopNotifier membuat NoopNotifier dengan informasi metadata konfigurasi yang aman.
func NewNoopNotifier(configured bool, chatID string, cooldownMinutes, sslWarnDays int) *NoopNotifier {
	return &NoopNotifier{
		configured:      configured,
		chatIDMasked:    maskChatID(chatID),
		cooldownMinutes: cooldownMinutes,
		sslWarnDays:     sslWarnDays,
	}
}

func (n *NoopNotifier) NotifyHealthEvent(_ HealthAlertEvent) {}
func (n *NoopNotifier) NotifyTicketEvent(_ TicketAlertEvent) {}

func (n *NoopNotifier) SendTest(_ context.Context, _ string) error {
	return ErrTelegramDisabled
}

func (n *NoopNotifier) Status() TelegramStatus {
	return TelegramStatus{
		Enabled:         false,
		Configured:      n.configured,
		ChatIDMasked:    n.chatIDMasked,
		CooldownMinutes: n.cooldownMinutes,
		SSLWarnDays:     n.sslWarnDays,
	}
}

func (n *NoopNotifier) Wait() {}
