package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/monitor"
)

func TestMocksiteScenariosWithMonitorChecker(t *testing.T) {
	state := newDefaultState()
	// Gunakan delay kecil khusus unit test agar eksekusi cepat sambil tetap melewati slow threshold.
	fastSlowMs := 150
	if _, err := state.Update(StateUpdateRequest{
		SlowDelayMs:    &fastSlowMs,
		DynamicDelayMs: &fastSlowMs,
	}); err != nil {
		t.Fatalf("failed updating test delay: %v", err)
	}

	srv := httptest.NewServer(newHandler(state, "127.0.0.1:9090"))
	defer srv.Close()

	parsedURL, err := url.Parse(srv.URL)
	if err != nil {
		t.Fatalf("failed parsing server url: %v", err)
	}

	checker := monitor.NewChecker(monitor.CheckerConfig{
		Timeout:           5 * time.Second,
		SlowThresholdMs:   100,
		DevAllowlistHosts: []string{parsedURL.Host},
	})

	t.Run("normal returns up with matching title", func(t *testing.T) {
		res := checker.Check(context.Background(), srv.URL+"/sites/normal")
		if res.Status != monitor.StatusUp {
			t.Fatalf("expected status up, got %q (err=%v)", res.Status, res.ErrorMessage)
		}
		if res.PageTitle == nil || !strings.Contains(*res.PageTitle, "Portal Pengaduan Warga Sandbox") {
			t.Fatalf("unexpected page title: %v", res.PageTitle)
		}
	})

	t.Run("lambat returns degraded", func(t *testing.T) {
		res := checker.Check(context.Background(), srv.URL+"/sites/lambat")
		if res.Status != monitor.StatusDegraded {
			t.Fatalf("expected status degraded, got %q (latency=%v)", res.Status, res.LatencyMs)
		}
	})

	t.Run("down-500 returns down and supports status toggle", func(t *testing.T) {
		res := checker.Check(context.Background(), srv.URL+"/sites/down-500")
		if res.Status != monitor.StatusDown || res.HTTPStatusCode == nil || *res.HTTPStatusCode != 500 {
			t.Fatalf("expected down/500, got status=%q code=%v", res.Status, res.HTTPStatusCode)
		}

		code503 := http.StatusServiceUnavailable
		if _, err := state.Update(StateUpdateRequest{DownStatusCode: &code503}); err != nil {
			t.Fatalf("failed setting down code 503: %v", err)
		}
		res503 := checker.Check(context.Background(), srv.URL+"/sites/down-500")
		if res503.Status != monitor.StatusDown || res503.HTTPStatusCode == nil || *res503.HTTPStatusCode != 503 {
			t.Fatalf("expected down/503, got status=%q code=%v", res503.Status, res503.HTTPStatusCode)
		}
	})

	t.Run("anomali-judol returns anomaly with judol flags", func(t *testing.T) {
		res := checker.Check(context.Background(), srv.URL+"/sites/anomali-judol")
		if res.Status != monitor.StatusAnomaly {
			t.Fatalf("expected anomaly, got %q", res.Status)
		}
		joined := strings.Join(res.AnomalyFlags, ",")
		if !strings.Contains(joined, "judol:slot gacor") || !strings.Contains(joined, "judol:judi online") {
			t.Fatalf("expected judol flags, got %v", res.AnomalyFlags)
		}
	})

	t.Run("anomali-deface returns anomaly with defacement flags", func(t *testing.T) {
		res := checker.Check(context.Background(), srv.URL+"/sites/anomali-deface")
		if res.Status != monitor.StatusAnomaly {
			t.Fatalf("expected anomaly, got %q", res.Status)
		}
		joined := strings.Join(res.AnomalyFlags, ",")
		if !strings.Contains(joined, "defacement:hacked by") || !strings.Contains(joined, "defacement:defaced by") {
			t.Fatalf("expected defacement flags, got %v", res.AnomalyFlags)
		}
	})

	t.Run("salah-judul returns generic nginx title", func(t *testing.T) {
		res := checker.Check(context.Background(), srv.URL+"/sites/salah-judul")
		if res.Status != monitor.StatusUp {
			t.Fatalf("expected status up, got %q", res.Status)
		}
		if res.PageTitle == nil || *res.PageTitle != "Welcome to nginx!" {
			t.Fatalf("expected 'Welcome to nginx!', got %v", res.PageTitle)
		}
	})

	t.Run("redirect-loop hits MaxRedirects limit", func(t *testing.T) {
		res := checker.Check(context.Background(), srv.URL+"/sites/redirect-loop")
		if res.Status != monitor.StatusDown {
			t.Fatalf("expected status down, got %q", res.Status)
		}
		if res.ErrorMessage == nil || *res.ErrorMessage != monitor.ErrTooManyRedirects.Error() {
			t.Fatalf("expected %q, got %v", monitor.ErrTooManyRedirects.Error(), res.ErrorMessage)
		}
	})

	t.Run("dinamis switches modes via /api/control", func(t *testing.T) {
		cases := []struct {
			mode       string
			wantStatus string
		}{
			{"up", monitor.StatusUp},
			{"slow", monitor.StatusDegraded},
			{"down", monitor.StatusDown},
			{"anomaly", monitor.StatusAnomaly},
		}

		for _, tc := range cases {
			body, _ := json.Marshal(map[string]any{"dynamic_mode": tc.mode})
			resp, err := http.Post(srv.URL+"/api/control", "application/json", bytes.NewReader(body))
			if err != nil {
				t.Fatalf("POST /api/control mode=%s failed: %v", tc.mode, err)
			}
			resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("POST /api/control mode=%s status=%d", tc.mode, resp.StatusCode)
			}

			res := checker.Check(context.Background(), srv.URL+"/sites/dinamis")
			if res.Status != tc.wantStatus {
				t.Fatalf("mode %s: expected status %q, got %q (err=%v)", tc.mode, tc.wantStatus, res.Status, res.ErrorMessage)
			}
		}
	})

	t.Run("control panel and health endpoint respond OK", func(t *testing.T) {
		resp, err := http.Get(srv.URL + "/control")
		if err != nil {
			t.Fatalf("GET /control failed: %v", err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("GET /control expected 200, got %d", resp.StatusCode)
		}

		healthResp, err := http.Get(srv.URL + "/health")
		if err != nil {
			t.Fatalf("GET /health failed: %v", err)
		}
		healthResp.Body.Close()
		if healthResp.StatusCode != http.StatusOK {
			t.Fatalf("GET /health expected 200, got %d", healthResp.StatusCode)
		}
	})
}
