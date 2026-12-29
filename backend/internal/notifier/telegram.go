package notifier

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	defaultTelegramAPIBaseURL = "https://api.telegram.org"
	defaultTelegramQueueSize  = 128
	defaultTelegramWorkers    = 3
	defaultTelegramTimeout    = 10 * time.Second
	defaultRetryBackoff       = 500 * time.Millisecond
	maxTelegramRetries        = 2
	maxRetryAfter             = 5 * time.Second
	maxResponseBodyBytes      = 64 * 1024
)

var (
	wibLocation    = time.FixedZone("WIB", 7*3600)
	botTokenPathRe = regexp.MustCompile(`bot[^/\s"']+(/|$)`)
)

// TelegramConfig menyimpan parameter runtime untuk TelegramNotifier.
type TelegramConfig struct {
	BotToken     string
	ChatID       string
	ThreadID     int
	APIBaseURL   string
	Timeout      time.Duration
	Cooldown     time.Duration
	SSLWarnDays  int
	AppBaseURL   string
	QueueSize    int
	Workers      int
	RetryBackoff time.Duration
	HTTPClient   *http.Client
	Now          func() time.Time
	Logger       *slog.Logger
}

type cooldownKey struct {
	kind      HealthEventKind
	serviceID int64
}

type telegramSendMessageRequest struct {
	ChatID                string `json:"chat_id"`
	MessageThreadID       int    `json:"message_thread_id,omitempty"`
	Text                  string `json:"text"`
	ParseMode             string `json:"parse_mode"`
	DisableWebPagePreview bool   `json:"disable_web_page_preview"`
}

type telegramAPIResponse struct {
	OK          bool   `json:"ok"`
	Description string `json:"description"`
	Parameters  *struct {
		RetryAfter int `json:"retry_after"`
	} `json:"parameters"`
}

// TelegramNotifier mengirim notifikasi ke Telegram Bot API secara asynchronous,
// non-blocking, terdeduplikasi cooldown, dan aman dari kebocoran token.
type TelegramNotifier struct {
	botToken     string
	chatID       string
	threadID     int
	apiBaseURL   string
	timeout      time.Duration
	cooldown     time.Duration
	sslWarnDays  int
	appBaseURL   string
	retryBackoff time.Duration
	client       *http.Client
	nowFn        func() time.Time
	logger       *slog.Logger

	cooldownMu sync.Mutex
	lastSent   map[cooldownKey]time.Time

	queueMu   sync.RWMutex
	closed    bool
	queue     chan string
	inflight  sync.WaitGroup
	workersWG sync.WaitGroup
}

// NewTelegramNotifier menginisialisasi worker pool TelegramNotifier.
func NewTelegramNotifier(cfg TelegramConfig) *TelegramNotifier {
	baseURL := strings.TrimRight(strings.TrimSpace(cfg.APIBaseURL), "/")
	if baseURL == "" {
		baseURL = defaultTelegramAPIBaseURL
	}
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = defaultTelegramTimeout
	}
	queueSize := cfg.QueueSize
	if queueSize <= 0 {
		queueSize = defaultTelegramQueueSize
	}
	workers := cfg.Workers
	if workers <= 0 {
		workers = defaultTelegramWorkers
	}
	backoff := cfg.RetryBackoff
	if backoff <= 0 {
		backoff = defaultRetryBackoff
	}
	client := cfg.HTTPClient
	if client == nil {
		client = &http.Client{}
	}
	nowFn := cfg.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	logger := cfg.Logger
	if logger == nil {
		logger = slog.Default()
	}

	n := &TelegramNotifier{
		botToken:     strings.TrimSpace(cfg.BotToken),
		chatID:       strings.TrimSpace(cfg.ChatID),
		threadID:     cfg.ThreadID,
		apiBaseURL:   baseURL,
		timeout:      timeout,
		cooldown:     cfg.Cooldown,
		sslWarnDays:  cfg.SSLWarnDays,
		appBaseURL:   strings.TrimRight(strings.TrimSpace(cfg.AppBaseURL), "/"),
		retryBackoff: backoff,
		client:       client,
		nowFn:        nowFn,
		logger:       logger,
		lastSent:     make(map[cooldownKey]time.Time),
		queue:        make(chan string, queueSize),
	}

	for i := 0; i < workers; i++ {
		n.workersWG.Add(1)
		go n.worker()
	}

	return n
}

func (n *TelegramNotifier) worker() {
	defer n.workersWG.Done()
	for text := range n.queue {
		deliveryBudget := time.Duration(maxTelegramRetries+1)*n.timeout + time.Duration(maxTelegramRetries)*maxRetryAfter + 2*time.Second
		ctx, cancel := context.WithTimeout(context.Background(), deliveryBudget)
		if err := n.sendMessage(ctx, text); err != nil {
			n.logger.Warn("gagal mengirim notifikasi Telegram", "error", err.Error())
		}
		cancel()
		n.inflight.Done()
	}
}

// NotifyHealthEvent memproses alert Pilar 1 dengan cooldown anti-spam dan enqueue non-blocking.
func (n *TelegramNotifier) NotifyHealthEvent(event HealthAlertEvent) {
	if !n.shouldSendHealthEvent(event) {
		return
	}
	text := n.formatHealthMessage(event)
	n.enqueue(text)
}

// NotifyTicketEvent memproses alert Pilar 4 dan enqueue non-blocking.
func (n *TelegramNotifier) NotifyTicketEvent(event TicketAlertEvent) {
	text := n.formatTicketMessage(event)
	n.enqueue(text)
}

// SendTest mengirim pesan uji secara sinkron ke Telegram untuk verifikasi konfigurasi oleh Admin Kominfo.
func (n *TelegramNotifier) SendTest(ctx context.Context, actorName string) error {
	actor := strings.TrimSpace(actorName)
	if actor == "" {
		actor = "Admin Kominfo"
	}
	nowStr := formatWIBTime(n.nowFn())
	text := fmt.Sprintf(
		"✅ <b>[PRIMA] Uji Koneksi Notifikasi Telegram</b>\n\n"+
			"<b>Status:</b> Koneksi bot berhasil terverifikasi\n"+
			"<b>Dipicu oleh:</b> %s\n"+
			"<b>Waktu:</b> %s",
		html.EscapeString(actor),
		html.EscapeString(nowStr),
	)
	return n.sendMessage(ctx, text)
}

// Status mengembalikan informasi status Telegram yang aman tanpa bot token.
func (n *TelegramNotifier) Status() TelegramStatus {
	return TelegramStatus{
		Enabled:         true,
		Configured:      n.botToken != "" && n.chatID != "",
		ChatIDMasked:    maskChatID(n.chatID),
		CooldownMinutes: int(n.cooldown / time.Minute),
		SSLWarnDays:     n.sslWarnDays,
	}
}

// Wait menunggu seluruh pekerjaan notifikasi yang sudah masuk antrean hingga selesai.
func (n *TelegramNotifier) Wait() {
	n.inflight.Wait()
}

// Close menghentikan worker pool dengan rapi setelah seluruh antrean terselesaikan.
func (n *TelegramNotifier) Close() {
	n.queueMu.Lock()
	if !n.closed {
		n.closed = true
		close(n.queue)
	}
	n.queueMu.Unlock()
	n.workersWG.Wait()
}

func (n *TelegramNotifier) shouldSendHealthEvent(event HealthAlertEvent) bool {
	n.cooldownMu.Lock()
	defer n.cooldownMu.Unlock()

	if event.Kind == HealthEventRecovery {
		delete(n.lastSent, cooldownKey{kind: HealthEventDown, serviceID: event.ServiceID})
		delete(n.lastSent, cooldownKey{kind: HealthEventAnomaly, serviceID: event.ServiceID})
		return true
	}

	if n.cooldown <= 0 {
		return true
	}

	now := n.nowFn()
	key := cooldownKey{kind: event.Kind, serviceID: event.ServiceID}
	if last, ok := n.lastSent[key]; ok && now.Sub(last) < n.cooldown {
		return false
	}
	n.lastSent[key] = now
	return true
}

func (n *TelegramNotifier) enqueue(text string) {
	n.queueMu.RLock()
	if n.closed {
		n.queueMu.RUnlock()
		return
	}
	n.inflight.Add(1)
	select {
	case n.queue <- text:
		n.queueMu.RUnlock()
	default:
		n.inflight.Done()
		n.queueMu.RUnlock()
		n.logger.Warn("antrean notifikasi Telegram penuh, pesan dilewati")
	}
}

func (n *TelegramNotifier) sendMessage(ctx context.Context, text string) error {
	payload := telegramSendMessageRequest{
		ChatID:                n.chatID,
		MessageThreadID:       n.threadID,
		Text:                  text,
		ParseMode:             "HTML",
		DisableWebPagePreview: true,
	}
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("%w: gagal menyusun payload JSON", ErrTelegramDelivery)
	}

	endpoint := fmt.Sprintf("%s/bot%s/sendMessage", n.apiBaseURL, n.botToken)
	var lastErr error

	for attempt := 0; attempt <= maxTelegramRetries; attempt++ {
		if ctx.Err() != nil {
			return fmt.Errorf("%w: %s", ErrTelegramDelivery, n.redact(ctx.Err().Error()))
		}

		reqCtx, cancel := context.WithTimeout(ctx, n.timeout)
		req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
		if err != nil {
			cancel()
			return fmt.Errorf("%w: %s", ErrTelegramDelivery, n.redact(err.Error()))
		}
		req.Header.Set("Content-Type", "application/json")

		resp, err := n.client.Do(req)
		if err != nil {
			cancel()
			lastErr = fmt.Errorf("%w: %s", ErrTelegramDelivery, n.redact(err.Error()))
			if attempt < maxTelegramRetries && ctx.Err() == nil {
				if !sleepWithContext(ctx, n.backoffForAttempt(attempt)) {
					return fmt.Errorf("%w: %s", ErrTelegramDelivery, n.redact(ctx.Err().Error()))
				}
				continue
			}
			return lastErr
		}

		respBody, readErr := io.ReadAll(io.LimitReader(resp.Body, maxResponseBodyBytes))
		_ = resp.Body.Close()
		cancel()

		if readErr != nil {
			lastErr = fmt.Errorf("%w: gagal membaca respons Telegram (%s)", ErrTelegramDelivery, n.redact(readErr.Error()))
			if attempt < maxTelegramRetries && ctx.Err() == nil {
				if !sleepWithContext(ctx, n.backoffForAttempt(attempt)) {
					return fmt.Errorf("%w: %s", ErrTelegramDelivery, n.redact(ctx.Err().Error()))
				}
				continue
			}
			return lastErr
		}

		var apiResp telegramAPIResponse
		_ = json.Unmarshal(respBody, &apiResp)

		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			if len(respBody) == 0 || apiResp.OK {
				return nil
			}
			desc := n.redact(strings.TrimSpace(apiResp.Description))
			if desc == "" {
				desc = "API Telegram mengembalikan ok=false"
			}
			return fmt.Errorf("%w: %s", ErrTelegramDelivery, desc)
		}

		desc := n.redact(strings.TrimSpace(apiResp.Description))
		if desc != "" {
			lastErr = fmt.Errorf("%w: HTTP %d (%s)", ErrTelegramDelivery, resp.StatusCode, desc)
		} else {
			lastErr = fmt.Errorf("%w: HTTP %d", ErrTelegramDelivery, resp.StatusCode)
		}

		isRetriable := resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500
		if isRetriable && attempt < maxTelegramRetries {
			delay := n.backoffForAttempt(attempt)
			if resp.StatusCode == http.StatusTooManyRequests && apiResp.Parameters != nil && apiResp.Parameters.RetryAfter > 0 {
				retryDelay := time.Duration(apiResp.Parameters.RetryAfter) * time.Second
				if retryDelay > maxRetryAfter {
					retryDelay = maxRetryAfter
				}
				delay = retryDelay
			}
			if !sleepWithContext(ctx, delay) {
				return fmt.Errorf("%w: %s", ErrTelegramDelivery, n.redact(ctx.Err().Error()))
			}
			continue
		}

		return lastErr
	}

	if lastErr != nil {
		return lastErr
	}
	return errors.New("pengiriman notifikasi Telegram gagal")
}

func (n *TelegramNotifier) backoffForAttempt(attempt int) time.Duration {
	delay := n.retryBackoff * time.Duration(attempt+1)
	if delay > maxRetryAfter {
		return maxRetryAfter
	}
	return delay
}

func (n *TelegramNotifier) redact(raw string) string {
	s := raw
	if n.botToken != "" {
		s = strings.ReplaceAll(s, n.botToken, "[REDACTED]")
	}
	s = botTokenPathRe.ReplaceAllString(s, "bot[REDACTED]$1")
	return s
}

func (n *TelegramNotifier) formatHealthMessage(event HealthAlertEvent) string {
	var b strings.Builder

	switch event.Kind {
	case HealthEventAnomaly:
		b.WriteString("🚨 <b>[PRIMA] ANOMALI KONTEN TERDETEKSI (URGENSI TINGGI)</b>\n\n")
	case HealthEventDown:
		b.WriteString("🔴 <b>[PRIMA] Layanan DOWN</b>\n\n")
	case HealthEventRecovery:
		b.WriteString("🟢 <b>[PRIMA] Layanan Pulih (RECOVERY)</b>\n\n")
	case HealthEventSSLWarning:
		b.WriteString("⚠️ <b>[PRIMA] Peringatan Sertifikat SSL/TLS</b>\n\n")
	default:
		b.WriteString("ℹ️ <b>[PRIMA] Notifikasi Monitoring Layanan</b>\n\n")
	}

	fmt.Fprintf(&b, "<b>Layanan:</b> %s\n", html.EscapeString(event.ServiceName))
	fmt.Fprintf(&b, "<b>OPD:</b> %s\n", html.EscapeString(event.OPDName))
	if strings.TrimSpace(event.URL) != "" {
		fmt.Fprintf(&b, "<b>URL:</b> %s\n", html.EscapeString(event.URL))
	}

	prev := strings.TrimSpace(event.PreviousStatus)
	if prev == "" {
		prev = "unchecked"
	}
	if event.Kind != HealthEventSSLWarning && strings.TrimSpace(event.CurrentStatus) != "" {
		fmt.Fprintf(&b, "<b>Perubahan Status:</b> <code>%s</code> → <code>%s</code>\n",
			html.EscapeString(prev),
			html.EscapeString(event.CurrentStatus),
		)
	}

	if event.HTTPStatusCode != nil || event.LatencyMs != nil {
		parts := make([]string, 0, 2)
		if event.HTTPStatusCode != nil {
			parts = append(parts, fmt.Sprintf("HTTP %d", *event.HTTPStatusCode))
		}
		if event.LatencyMs != nil {
			parts = append(parts, fmt.Sprintf("%d ms", *event.LatencyMs))
		}
		fmt.Fprintf(&b, "<b>Respons:</b> %s\n", html.EscapeString(strings.Join(parts, " · ")))
	}

	if event.Kind == HealthEventSSLWarning && event.SSLDaysRemaining != nil {
		days := *event.SSLDaysRemaining
		if days <= 0 {
			fmt.Fprintf(&b, "<b>Sertifikat SSL:</b> Kedaluwarsa (%d hari)\n", days)
		} else {
			fmt.Fprintf(&b, "<b>Sertifikat SSL:</b> Tersisa %d hari\n", days)
		}
		if event.SSLExpiresAt != nil {
			fmt.Fprintf(&b, "<b>Kedaluwarsa Pada:</b> %s\n", html.EscapeString(formatWIBTime(*event.SSLExpiresAt)))
		}
	}

	if len(event.AnomalyFlags) > 0 {
		escapedFlags := make([]string, 0, len(event.AnomalyFlags))
		for _, flag := range event.AnomalyFlags {
			if trimmed := strings.TrimSpace(flag); trimmed != "" {
				escapedFlags = append(escapedFlags, html.EscapeString(trimmed))
			}
		}
		if len(escapedFlags) > 0 {
			fmt.Fprintf(&b, "<b>Indikasi Anomali:</b> %s\n", strings.Join(escapedFlags, ", "))
		}
	}

	if errMsg := strings.TrimSpace(event.ErrorMessage); errMsg != "" {
		fmt.Fprintf(&b, "<b>Detail Error:</b> %s\n", html.EscapeString(errMsg))
	}

	if event.Kind == HealthEventAnomaly {
		b.WriteString("<b>Tindakan:</b> Segera lakukan verifikasi konten &amp; eskalasi ke <b>BEKASIKAB-CSIRT</b>.\n")
	}

	checkedAt := event.CheckedAt
	if checkedAt.IsZero() {
		checkedAt = n.nowFn()
	}
	fmt.Fprintf(&b, "<b>Waktu Cek:</b> %s", html.EscapeString(formatWIBTime(checkedAt)))

	if n.appBaseURL != "" && event.ServiceID > 0 {
		link := fmt.Sprintf("%s/services/%d", n.appBaseURL, event.ServiceID)
		fmt.Fprintf(&b, "\n\n🔗 <a href=\"%s\">Buka Detail Layanan di PRIMA</a>", html.EscapeString(link))
	}

	return b.String()
}

func (n *TelegramNotifier) formatTicketMessage(event TicketAlertEvent) string {
	var b strings.Builder

	switch event.Kind {
	case TicketEventEscalated:
		b.WriteString("🚨 <b>[PRIMA] Eskalasi Tiket ke BEKASIKAB-CSIRT</b>\n\n")
	case TicketEventResolved:
		b.WriteString("✅ <b>[PRIMA] Tiket Insiden Diselesaikan</b>\n\n")
	default:
		if event.EscalationTarget == "bekasikab_csirt" {
			b.WriteString("🚨 <b>[PRIMA] Tiket Baru — Eskalasi BEKASIKAB-CSIRT</b>\n\n")
		} else {
			b.WriteString("🎫 <b>[PRIMA] Tiket Insiden Baru</b>\n\n")
		}
	}

	if strings.TrimSpace(event.TicketCode) != "" {
		fmt.Fprintf(&b, "<b>Kode Tiket:</b> <code>%s</code>\n", html.EscapeString(event.TicketCode))
	}
	fmt.Fprintf(&b, "<b>Judul:</b> %s\n", html.EscapeString(event.Title))
	fmt.Fprintf(&b, "<b>Layanan:</b> %s\n", html.EscapeString(event.ServiceName))
	fmt.Fprintf(&b, "<b>OPD:</b> %s\n", html.EscapeString(event.OPDName))
	fmt.Fprintf(&b, "<b>Kategori / Prioritas:</b> %s · %s\n",
		html.EscapeString(event.Category),
		html.EscapeString(strings.ToUpper(event.Priority)),
	)
	fmt.Fprintf(&b, "<b>Status / Target:</b> %s · %s\n",
		html.EscapeString(event.Status),
		html.EscapeString(event.EscalationTarget),
	)
	if actor := strings.TrimSpace(event.ActorName); actor != "" {
		fmt.Fprintf(&b, "<b>Aktor:</b> %s\n", html.EscapeString(actor))
	}
	if note := strings.TrimSpace(event.Note); note != "" {
		fmt.Fprintf(&b, "<b>Catatan:</b> %s\n", html.EscapeString(note))
	}

	occurred := event.OccurredAt
	if occurred.IsZero() {
		occurred = n.nowFn()
	}
	fmt.Fprintf(&b, "<b>Waktu:</b> %s", html.EscapeString(formatWIBTime(occurred)))

	if n.appBaseURL != "" && event.TicketID > 0 {
		link := fmt.Sprintf("%s/tickets/%d", n.appBaseURL, event.TicketID)
		fmt.Fprintf(&b, "\n\n🔗 <a href=\"%s\">Buka Detail Tiket di PRIMA</a>", html.EscapeString(link))
	}

	return b.String()
}

func maskChatID(chatID string) string {
	s := strings.TrimSpace(chatID)
	if s == "" {
		return ""
	}
	if len(s) <= 4 {
		return "****"
	}
	if len(s) <= 7 {
		return s[:2] + "****"
	}
	return s[:4] + "****" + s[len(s)-3:]
}

func formatWIBTime(t time.Time) string {
	return t.In(wibLocation).Format("02 Jan 2006 15:04:05 WIB")
}

func sleepWithContext(ctx context.Context, d time.Duration) bool {
	if d <= 0 {
		return ctx.Err() == nil
	}
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}
