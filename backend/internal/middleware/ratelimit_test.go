package middleware

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
)

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestRateLimiter_EnforcesLimitAndReturns429Envelope(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	now := time.Date(2026, 4, 10, 10, 0, 0, 0, time.UTC)
	mw := NewRateLimiter(ctx, RateLimiterConfig{
		MaxRequests: 3,
		Window:      60 * time.Second,
		TrustProxy:  false,
		Logger:      discardLogger(),
		Now:         func() time.Time { return now },
	})

	h := mw(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	for i := 1; i <= 3; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req.RemoteAddr = "203.0.113.10:54321"
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("request %d: expected 200, got %d", i, rec.Code)
		}
	}

	// Request ke max+1 harus ditolak dengan 429 + Retry-After + envelope TOO_MANY_REQUESTS.
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	req.RemoteAddr = "203.0.113.10:54322"
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 on max+1 request, got %d", rec.Code)
	}

	retryHeader := rec.Header().Get("Retry-After")
	retrySec, err := strconv.Atoi(retryHeader)
	if err != nil || retrySec < 1 {
		t.Fatalf("expected valid Retry-After >= 1, got %q", retryHeader)
	}

	var body struct {
		Success bool `json:"success"`
		Error   struct {
			Code    string         `json:"code"`
			Message string         `json:"message"`
			Details map[string]int `json:"details"`
		} `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("failed to decode 429 body: %v", err)
	}
	if body.Success {
		t.Fatal("expected success=false in 429 response")
	}
	if body.Error.Code != httpx.CodeTooManyRequests {
		t.Fatalf("expected code %q, got %q", httpx.CodeTooManyRequests, body.Error.Code)
	}
	if body.Error.Details["retry_after_seconds"] != retrySec {
		t.Fatalf("expected details.retry_after_seconds=%d, got %d", retrySec, body.Error.Details["retry_after_seconds"])
	}
}

func TestRateLimiter_IsolatesDifferentIPsAndRecoversAfterWindow(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var mu sync.Mutex
	current := time.Date(2026, 4, 10, 10, 0, 0, 0, time.UTC)
	nowFn := func() time.Time {
		mu.Lock()
		defer mu.Unlock()
		return current
	}

	mw := NewRateLimiter(ctx, RateLimiterConfig{
		MaxRequests: 2,
		Window:      30 * time.Second,
		TrustProxy:  false,
		Logger:      discardLogger(),
		Now:         nowFn,
	})

	h := mw(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// Habiskan kuota IP A
	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req.RemoteAddr = "198.51.100.1:1000"
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("IP A request %d expected 200, got %d", i+1, rec.Code)
		}
	}

	// IP A sekarang terblokir
	reqBlocked := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	reqBlocked.RemoteAddr = "198.51.100.1:1001"
	recBlocked := httptest.NewRecorder()
	h.ServeHTTP(recBlocked, reqBlocked)
	if recBlocked.Code != http.StatusTooManyRequests {
		t.Fatalf("IP A expected 429, got %d", recBlocked.Code)
	}

	// IP B tetap lolos (terisolasi)
	reqOther := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	reqOther.RemoteAddr = "198.51.100.2:1001"
	recOther := httptest.NewRecorder()
	h.ServeHTTP(recOther, reqOther)
	if recOther.Code != http.StatusOK {
		t.Fatalf("IP B expected 200, got %d", recOther.Code)
	}

	// Majukan waktu melewati window -> IP A pulih kembali
	mu.Lock()
	current = current.Add(31 * time.Second)
	mu.Unlock()

	reqRecovered := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	reqRecovered.RemoteAddr = "198.51.100.1:1002"
	recRecovered := httptest.NewRecorder()
	h.ServeHTTP(recRecovered, reqRecovered)
	if recRecovered.Code != http.StatusOK {
		t.Fatalf("IP A expected 200 after window elapsed, got %d", recRecovered.Code)
	}
}

func TestRateLimiter_TrustProxyHeaderBehavior(t *testing.T) {
	okHandler := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	t.Run("trustProxy false ignores X-Forwarded-For and X-Real-IP", func(t *testing.T) {
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		mw := NewRateLimiter(ctx, RateLimiterConfig{
			MaxRequests: 1,
			Window:      time.Minute,
			TrustProxy:  false,
			Logger:      discardLogger(),
		})
		h := mw(okHandler)

		req1 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req1.RemoteAddr = "192.0.2.50:4000"
		req1.Header.Set("X-Forwarded-For", "198.51.100.10")
		rec1 := httptest.NewRecorder()
		h.ServeHTTP(rec1, req1)
		if rec1.Code != http.StatusOK {
			t.Fatalf("req1 expected 200, got %d", rec1.Code)
		}

		// Coba spoof X-Forwarded-For berbeda dari RemoteAddr yang sama -> harus tetap 429
		req2 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req2.RemoteAddr = "192.0.2.50:4001"
		req2.Header.Set("X-Forwarded-For", "198.51.100.99")
		req2.Header.Set("X-Real-IP", "198.51.100.88")
		rec2 := httptest.NewRecorder()
		h.ServeHTTP(rec2, req2)
		if rec2.Code != http.StatusTooManyRequests {
			t.Fatalf("req2 with spoofed headers expected 429 when trustProxy=false, got %d", rec2.Code)
		}
	})

	t.Run("trustProxy true uses X-Forwarded-For first valid IP and X-Real-IP", func(t *testing.T) {
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		mw := NewRateLimiter(ctx, RateLimiterConfig{
			MaxRequests: 1,
			Window:      time.Minute,
			TrustProxy:  true,
			Logger:      discardLogger(),
		})
		h := mw(okHandler)

		req1 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req1.RemoteAddr = "10.0.0.1:4000"
		req1.Header.Set("X-Forwarded-For", "198.51.100.10, 10.0.0.1")
		rec1 := httptest.NewRecorder()
		h.ServeHTTP(rec1, req1)
		if rec1.Code != http.StatusOK {
			t.Fatalf("req1 expected 200, got %d", rec1.Code)
		}

		// XFF klien berbeda lewat proxy yang sama -> harus lolos
		req2 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req2.RemoteAddr = "10.0.0.1:4001"
		req2.Header.Set("X-Forwarded-For", "198.51.100.11, 10.0.0.1")
		rec2 := httptest.NewRecorder()
		h.ServeHTTP(rec2, req2)
		if rec2.Code != http.StatusOK {
			t.Fatalf("req2 from different XFF client expected 200, got %d", rec2.Code)
		}

		// XFF klien pertama lagi -> harus 429
		req3 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req3.RemoteAddr = "10.0.0.1:4002"
		req3.Header.Set("X-Forwarded-For", "198.51.100.10, 10.0.0.1")
		rec3 := httptest.NewRecorder()
		h.ServeHTTP(rec3, req3)
		if rec3.Code != http.StatusTooManyRequests {
			t.Fatalf("req3 from same XFF client expected 429, got %d", rec3.Code)
		}

		// Fallback X-Real-IP saat XFF kosong
		req4 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req4.RemoteAddr = "10.0.0.1:4003"
		req4.Header.Set("X-Real-IP", "198.51.100.12")
		rec4 := httptest.NewRecorder()
		h.ServeHTTP(rec4, req4)
		if rec4.Code != http.StatusOK {
			t.Fatalf("req4 via X-Real-IP expected 200, got %d", rec4.Code)
		}
	})
}

func TestRateLimiter_ConcurrentAccess(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	const maxAllowed = 10
	const totalRequests = 40

	mw := NewRateLimiter(ctx, RateLimiterConfig{
		MaxRequests:     maxAllowed,
		Window:          time.Minute,
		TrustProxy:      false,
		CleanupInterval: 5 * time.Millisecond,
		Logger:          discardLogger(),
	})

	h := mw(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	var okCount atomic.Int32
	var limitedCount atomic.Int32
	var wg sync.WaitGroup
	wg.Add(totalRequests)

	for i := 0; i < totalRequests; i++ {
		go func(idx int) {
			defer wg.Done()
			req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
			req.RemoteAddr = "203.0.113.77:" + strconv.Itoa(10000+idx)
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			switch rec.Code {
			case http.StatusOK:
				okCount.Add(1)
			case http.StatusTooManyRequests:
				limitedCount.Add(1)
			default:
				t.Errorf("unexpected status %d", rec.Code)
			}
		}(i)
	}
	wg.Wait()

	if okCount.Load() != maxAllowed {
		t.Fatalf("expected exactly %d allowed requests, got %d", maxAllowed, okCount.Load())
	}
	if limitedCount.Load() != totalRequests-maxAllowed {
		t.Fatalf("expected %d rate-limited requests, got %d", totalRequests-maxAllowed, limitedCount.Load())
	}
}
