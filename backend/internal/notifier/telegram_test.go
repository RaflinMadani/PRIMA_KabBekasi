package notifier

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type capturedTelegramRequest struct {
	Path    string
	Payload telegramSendMessageRequest
}

func TestTelegramNotifier_PayloadAndHTMLEscaping(t *testing.T) {
	var mu sync.Mutex
	var captured []capturedTelegramRequest

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload telegramSendMessageRequest
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Errorf("failed to decode request JSON: %v", err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		mu.Lock()
		captured = append(captured, capturedTelegramRequest{Path: r.URL.Path, Payload: payload})
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true,"result":{"message_id":101}}`))
	}))
	defer srv.Close()

	n := NewTelegramNotifier(TelegramConfig{
		BotToken:     "999999:SECRET_TOKEN_ABC",
		ChatID:       "-100123456789",
		ThreadID:     77,
		APIBaseURL:   srv.URL,
		Timeout:      5 * time.Second,
		Cooldown:     30 * time.Minute,
		SSLWarnDays:  14,
		AppBaseURL:   "http://localhost:5173",
		RetryBackoff: 10 * time.Millisecond,
		Logger:       slog.New(slog.NewTextHandler(io.Discard, nil)),
	})
	defer n.Close()

	code := 200
	lat := 240
	n.NotifyHealthEvent(HealthAlertEvent{
		Kind:           HealthEventAnomaly,
		ServiceID:      15,
		ServiceName:    `Portal <script>alert("xss")</script> & Info`,
		OPDName:        `Dinas 'A' & "B"`,
		URL:            "https://example.bekasikab.go.id/?a=1&b=<tag>",
		PreviousStatus: "up",
		CurrentStatus:  "anomaly",
		HTTPStatusCode: &code,
		LatencyMs:      &lat,
		AnomalyFlags:   []string{`kata_terlarang:<slot>&"gacor"`},
		ErrorMessage:   `body contains <script> & 'quote'`,
		CheckedAt:      time.Date(2026, 4, 20, 10, 0, 0, 0, time.UTC),
	})
	n.Wait()

	mu.Lock()
	defer mu.Unlock()
	if len(captured) != 1 {
		t.Fatalf("expected 1 telegram request, got %d", len(captured))
	}

	req := captured[0]
	if req.Path != "/bot999999:SECRET_TOKEN_ABC/sendMessage" {
		t.Fatalf("unexpected request path: %q", req.Path)
	}
	if req.Payload.ChatID != "-100123456789" {
		t.Fatalf("unexpected chat_id: %q", req.Payload.ChatID)
	}
	if req.Payload.MessageThreadID != 77 {
		t.Fatalf("unexpected message_thread_id: %d", req.Payload.MessageThreadID)
	}
	if req.Payload.ParseMode != "HTML" {
		t.Fatalf("expected parse_mode HTML, got %q", req.Payload.ParseMode)
	}
	if !req.Payload.DisableWebPagePreview {
		t.Fatal("expected disable_web_page_preview=true")
	}

	text := req.Payload.Text
	if strings.Contains(text, "<script>") {
		t.Fatalf("raw <script> tag leaked into Telegram HTML message: %s", text)
	}
	for _, want := range []string{
		"&lt;script&gt;alert(&#34;xss&#34;)&lt;/script&gt; &amp; Info",
		"Dinas &#39;A&#39; &amp; &#34;B&#34;",
		"kata_terlarang:&lt;slot&gt;&amp;&#34;gacor&#34;",
		"BEKASIKAB-CSIRT",
		`href="http://localhost:5173/services/15"`,
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("expected Telegram message to contain %q, got:\n%s", want, text)
		}
	}
}

func TestTelegramNotifier_CooldownAndRecoveryReset(t *testing.T) {
	var count atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		count.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer srv.Close()

	now := time.Date(2026, 4, 20, 9, 0, 0, 0, time.UTC)
	var clockMu sync.Mutex
	clock := func() time.Time {
		clockMu.Lock()
		defer clockMu.Unlock()
		return now
	}
	advance := func(d time.Duration) {
		clockMu.Lock()
		now = now.Add(d)
		clockMu.Unlock()
	}

	n := NewTelegramNotifier(TelegramConfig{
		BotToken:     "123:TOKEN",
		ChatID:       "-1001",
		APIBaseURL:   srv.URL,
		Cooldown:     30 * time.Minute,
		RetryBackoff: 5 * time.Millisecond,
		Now:          clock,
		Logger:       slog.New(slog.NewTextHandler(io.Discard, nil)),
	})
	defer n.Close()

	downEvt := HealthAlertEvent{
		Kind:           HealthEventDown,
		ServiceID:      7,
		ServiceName:    "Portal Retribusi",
		OPDName:        "Bapenda",
		PreviousStatus: "up",
		CurrentStatus:  "down",
	}

	// 1. Pertama kali down -> terkirim.
	n.NotifyHealthEvent(downEvt)
	n.Wait()
	if got := count.Load(); got != 1 {
		t.Fatalf("expected 1 message after first down, got %d", got)
	}

	// 2. Down lagi 10 menit kemudian (masih dalam cooldown 30m) -> di-suppress.
	advance(10 * time.Minute)
	n.NotifyHealthEvent(downEvt)
	n.Wait()
	if got := count.Load(); got != 1 {
		t.Fatalf("expected duplicate down within cooldown to be suppressed, got %d", got)
	}

	// 3. Recovery -> langsung terkirim dan mereset cooldown down.
	advance(5 * time.Minute)
	n.NotifyHealthEvent(HealthAlertEvent{
		Kind:           HealthEventRecovery,
		ServiceID:      7,
		ServiceName:    "Portal Retribusi",
		OPDName:        "Bapenda",
		PreviousStatus: "down",
		CurrentStatus:  "up",
	})
	n.Wait()
	if got := count.Load(); got != 2 {
		t.Fatalf("expected recovery message to be sent immediately, got %d", got)
	}

	// 4. Down lagi 1 menit setelah recovery -> langsung terkirim karena cooldown telah di-reset.
	advance(1 * time.Minute)
	n.NotifyHealthEvent(downEvt)
	n.Wait()
	if got := count.Load(); got != 3 {
		t.Fatalf("expected down after recovery reset to be sent, got %d", got)
	}

	// 5. Setelah cooldown habis (31 menit) -> terkirim lagi.
	advance(31 * time.Minute)
	n.NotifyHealthEvent(downEvt)
	n.Wait()
	if got := count.Load(); got != 4 {
		t.Fatalf("expected down after cooldown expiry to be sent, got %d", got)
	}
}

func TestTelegramNotifier_RetryOn500And429AndNonBlockingFailure(t *testing.T) {
	var attempts atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		n := attempts.Add(1)
		w.Header().Set("Content-Type", "application/json")
		switch n {
		case 1:
			w.WriteHeader(http.StatusInternalServerError)
			_, _ = w.Write([]byte(`{"ok":false,"description":"internal error"}`))
		case 2:
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"ok":false,"description":"Too Many Requests","parameters":{"retry_after":1}}`))
		default:
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"ok":true}`))
		}
	}))
	defer srv.Close()

	n := NewTelegramNotifier(TelegramConfig{
		BotToken:     "123:RETRY_TOKEN",
		ChatID:       "-100999",
		APIBaseURL:   srv.URL,
		Timeout:      3 * time.Second,
		RetryBackoff: 10 * time.Millisecond,
		Logger:       slog.New(slog.NewTextHandler(io.Discard, nil)),
	})
	defer n.Close()

	if err := n.SendTest(context.Background(), "admin"); err != nil {
		t.Fatalf("expected SendTest to succeed on 3rd attempt after 500 & 429, got: %v", err)
	}
	if got := attempts.Load(); got != 3 {
		t.Fatalf("expected 3 total attempts, got %d", got)
	}
}

func TestTelegramNotifier_RedactsBotTokenFromErrorsAndLogs(t *testing.T) {
	// Buat server yang langsung ditutup agar client.Do menghasilkan *url.Error yang mengandung URL lengkap beserta token.
	closedSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	closedURL := closedSrv.URL
	closedSrv.Close()

	const secretToken = "987654321:SUPER_SECRET_BOT_TOKEN_XYZ"
	var logBuf bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logBuf, &slog.HandlerOptions{Level: slog.LevelDebug}))

	n := NewTelegramNotifier(TelegramConfig{
		BotToken:     secretToken,
		ChatID:       "-1001234567890",
		APIBaseURL:   closedURL,
		Timeout:      2 * time.Second,
		RetryBackoff: 5 * time.Millisecond,
		Logger:       logger,
	})
	defer n.Close()

	// 1. Uji error sinkron dari SendTest.
	err := n.SendTest(context.Background(), "admin")
	if err == nil {
		t.Fatal("expected error against closed server, got nil")
	}
	if strings.Contains(err.Error(), secretToken) {
		t.Fatalf("bot token leaked in returned error: %v", err)
	}

	// 2. Uji log asinkron dari worker pool.
	n.NotifyTicketEvent(TicketAlertEvent{
		Kind:             TicketEventEscalated,
		TicketID:         99,
		TicketCode:       "INC-2026-0099",
		ServiceName:      "Portal Uji",
		OPDName:          "Diskominfosantik",
		Title:            "Eskalasi CSIRT",
		Category:         "content_anomaly",
		Priority:         "critical",
		Status:           "in_progress",
		EscalationTarget: "bekasikab_csirt",
		ActorName:        "Admin",
		Note:             "Indikasi defacement",
	})
	n.Wait()

	if strings.Contains(logBuf.String(), secretToken) {
		t.Fatalf("bot token leaked in slog output: %s", logBuf.String())
	}

	// 3. Status() tidak pernah membocorkan token dan menyamarkan chat_id.
	st := n.Status()
	if !st.Enabled || !st.Configured {
		t.Fatalf("unexpected status: %+v", st)
	}
	if st.ChatIDMasked == "-1001234567890" || !strings.Contains(st.ChatIDMasked, "****") {
		t.Fatalf("expected chat_id to be masked, got %q", st.ChatIDMasked)
	}
}
